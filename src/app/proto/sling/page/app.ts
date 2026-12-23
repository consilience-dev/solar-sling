import { DT, type GameRenderer } from '@/contracts';
import { createGuide, type GuideHandle, type Target } from '@/ui/guide';
import { newRun } from '../sim';
import type { ProtoSystem, RunState } from '../types';
import { slingStrength } from '../view/effects';
import { formatChange, RUNGS, rungsCrossed } from '../view/ladder';
import type { Cue, Meter, Picture } from '../view/picture';
import type { SlingScene } from '../view/scene';
import { Cards, formatTime } from './cards';
import { Flight } from './flight';
import { Hud } from './hud';
import { type Command, Input } from './input';
import { Labels, type Named } from './labels';
import { type LessonId, lessonDue, makeLessons, type Spot } from './lessons';
import { Awake, toggleFullscreen } from './screen';
import type { Sound } from './sound';
import { PadStatus } from './status';

const TUNING = {
  maxFrame: 0.1,
  /** Seconds the stars are shown between two systems, and the wreck before the end card. */
  between: 2,
  /** The light of a lesson around the held world, in radii of its ring. */
  holdLight: 1.3,
  mostLight: 0.46,
  /** How far above the held world's edge its gain is written, as a share of the height. */
  gainLift: 0.045,
  /** Out of the gate past the last rung, before the card that says so. */
  won: 0.9,
  wreck: 1.6,
  /** The world stands still for this long after a hit. */
  hitStop: 0.07,
  pulseFade: 2.5,
  /** How far inside the picture a thing must be to count as seen, as a share of it. */
  seen: 0.12,
  /** After the look around, time comes up to speed over this long. */
  easeIn: 0.3,
  /** While the world stands still, its rocks show this many world seconds of their way, again and again. */
  ghost: 3,
};

export type Phase = 'start' | 'loading' | 'look' | 'fly' | 'between' | 'won' | 'wreck' | 'end';

export interface AppParts {
  renderer: GameRenderer;
  scene: SlingScene;
  ui: HTMLElement;
  canvas: HTMLCanvasElement;
  sound: Sound;
  /** Builds the system that the run enters next. System 0 is home. */
  makeSystem(index: number, seed: number): ProtoSystem;
}

/** The prototype from its start card to its end card: one flight at a time, the readout, the guide and the sound. */
export class App {
  phase: Phase = 'start';
  flight: Flight;
  run: RunState = newRun();
  seed = 1;
  time = 0;
  /** Every cue since the hooks last asked. */
  readonly log: Cue[] = [];
  readonly input: Input;
  readonly guide: GuideHandle;
  private readonly lessons = makeLessons(() => this.input.names);
  private readonly hud: Hud;
  private readonly labels: Labels;
  private readonly cards: Cards;
  private readonly status: PadStatus;
  private readonly awake = new Awake();
  private isPaused = false;
  /** Finished runs of this session, and the shortest time of those that won. */
  private runs = 0;
  private best: number | null = null;
  private readonly given = new Set<LessonId>();
  private isFrozen = false;
  private taught = false;
  private accumulator = 0;
  private hitStop = 0;
  /** Real seconds in the look around. */
  private lookTime = 0;
  /** Real seconds since the look around ended. */
  private sinceGo = 0;
  private wait = 0;
  private sinceSling: number | null = null;
  private quiet = 0;
  /** Where the gain of the hold is, or last was, in shares of the screen. */
  private gainAt = { x: 0.5, y: 0.5 };
  private pulse = { fuel: 0, boost: 0 };
  /** What happened since the last drawing. */
  private cues: Cue[] = [];

  constructor(private readonly o: AppParts) {
    this.input = new Input(o.canvas);
    const world = document.createElement('div');
    world.className = 'names';
    o.ui.append(world);
    this.labels = new Labels(world);
    this.hud = new Hud(o.ui);
    this.guide = createGuide({
      mount: o.ui,
      lessons: this.lessons,
      skipKey: () => this.input.names.skip,
      target: (name) => this.target(name as Spot),
      onFreeze: () => {
        this.isFrozen = true;
        o.sound.freeze(true);
      },
      onResume: () => {
        this.isFrozen = false;
        this.quiet = 0;
        o.sound.freeze(false);
      },
    });
    this.cards = new Cards(
      o.ui,
      () => this.input.names,
      () => this.begin(),
      () => this.pause(false),
    );
    this.status = new PadStatus(o.ui);
    this.input.onPress = (what, isPad) => this.pressed(what, isPad);
    this.input.onCommand = (what) => this.command(what);
    this.flight = this.build();
    this.hud.root.classList.add('off');
    this.cards.start();
  }

  /** True when the press was for the page and not for the ship. */
  private pressed(what: 'hold' | 'boost' | 'steer', isPad: boolean): boolean {
    this.o.sound.wake();
    const open = this.lessons.find((l) => l.id === this.guide.active);
    if (this.isPaused || this.phase === 'start' || this.phase === 'end') {
      if (what === 'hold') this.cards.press();
      return true;
    }
    if (open) {
      if (!('key' in open.until)) return false;
      if (isPad && what !== 'steer') this.guide.press();
      return true;
    }
    if (what === 'hold' && this.phase === 'look') this.go();
    else return this.phase !== 'fly';
    return true;
  }

  private command(what: Command): void {
    if (what === 'fill') toggleFullscreen();
    else if (what === 'pause') this.pause(!this.isPaused);
    else if (what === 'skip') this.guide.skip();
    else if (this.isPaused || this.phase !== 'fly') this.cards.toggleFlyingStart();
  }

  /** Only a flight can be paused: a lesson and the look around stand still by themselves. */
  private pause(isPaused: boolean): void {
    if (isPaused === this.isPaused || this.phase !== 'fly' || this.guide.active) return;
    this.isPaused = isPaused;
    this.o.sound.freeze(isPaused);
    if (isPaused) this.cards.pause();
    else {
      this.cards.hide();
      this.o.canvas.focus();
    }
  }

  /** From the look around to the ship. */
  go(easeIn = true): void {
    if (this.phase !== 'look') return;
    this.sinceGo = easeIn ? 0 : TUNING.easeIn;
    this.phase = 'fly';
    this.cards.hide();
    this.labels.clear();
  }

  /** Loads the system on show, for the picture behind the start card. */
  async load(): Promise<void> {
    await this.o.scene.load(this.flight.spec);
  }

  /** Again starts without the guide, and so do tests that ask for it. */
  skipLessons(): void {
    this.guide.skipAll();
    for (const { id } of this.lessons) this.given.add(id);
  }

  private build(): Flight {
    return new Flight(this.o.makeSystem(this.run.system, this.seed), this.run);
  }

  private begin(): void {
    this.o.sound.start();
    this.o.canvas.focus();
    if (this.taught) {
      this.skipLessons();
      this.seed++;
    }
    this.taught = true;
    void this.start(this.seed);
  }

  /** A new run. `system` 0 is home. */
  async start(seed: number, system = 0): Promise<void> {
    this.seed = seed;
    this.run = { ...newRun(), system };
    this.isPaused = false;
    await this.enter();
  }

  private async enter(): Promise<void> {
    this.flight = this.build();
    this.phase = 'loading';
    this.labels.clear();
    this.hitStop = 0;
    await this.o.scene.load(this.flight.spec);
    this.accumulator = 0;
    this.sinceSling = null;
    this.quiet = 0;
    this.cues = [];
    this.hud.reset(this.flight.w);
    this.hud.root.classList.remove('off');
    this.phase = 'look';
    if (this.cards.isFlyingStart) this.go();
    else this.cards.look();
  }

  /** Everything is on the screen from the second system on, and after Again. */
  private shows(what: 'fuel' | 'orb' | 'gate'): boolean {
    return this.run.system > 0 || this.given.has(what);
  }

  /** Real seconds pass: the world flies unless it is stopped. */
  advance(seconds: number): void {
    const dt = Math.min(seconds, TUNING.maxFrame);
    this.input.poll();
    this.cards.frame(dt);
    this.awake.want(this.phase !== 'start' && this.phase !== 'end' && !this.isPaused);
    if (this.isPaused) return;
    if (this.guide.active) {
      this.guide.frame(dt);
      const lesson = this.guide.active;
      const now = this.input.read();
      // The first release always pays in full: the lesson asked for it at the right moment.
      if (lesson === 'hold' && now.hold) this.guide.did('hold');
      else if (lesson === 'release' && !now.hold) this.guide.did('release');
      else if (lesson === 'boost' && now.boost) this.guide.did('boost');
      if (lesson === 'release' && !this.guide.active) this.flight.payInFull();
      return;
    }
    this.time += dt;
    this.quiet += dt;
    this.lookTime = this.phase === 'look' ? this.lookTime + dt : 0;
    if (this.phase === 'between' || this.phase === 'won' || this.phase === 'wreck') {
      this.wait -= dt;
      if (this.wait <= 0) this.next();
      return;
    }
    if (this.phase !== 'fly') return;
    const frozen = Math.min(dt, this.hitStop);
    this.hitStop -= frozen;
    this.sinceGo += dt;
    const pace = Math.min(1, this.sinceGo / TUNING.easeIn);
    this.accumulator += (dt - frozen) * pace;
    while (this.accumulator >= DT && !this.isFrozen && this.phase === 'fly') {
      this.accumulator -= DT;
      this.tick();
    }
  }

  /** One tick of the sim, and the lesson it may call for. */
  tick(): void {
    const { flight } = this;
    if (this.phase !== 'fly') return;
    const cues = flight.step(this.input.read());
    for (const c of cues) this.react(c);
    this.cues.push(...cues);
    this.log.push(...cues);
    if (this.sinceSling !== null) this.sinceSling += DT;
    if (flight.outcome) this.leave(flight.outcome);
    else if (this.run.system === 0) this.teach();
  }

  private teach(): void {
    const { flight: f } = this;
    if (f.hold) this.given.add('hold');
    const due = lessonDue(
      {
        held: f.hold !== null,
        inReach: this.inReach(),
        // The last call: this lesson has to come before the line snaps, green or not.
        ripe: f.hold !== null && (f.hold.isLast || (f.hold.max && f.course.isGood)),
        winding: f.hold !== null && f.hold.stage !== 'white',
        sinceSling: this.sinceSling,
        quiet: this.quiet,
        boostLeft: f.boost.level > 0,
        sees: {
          star: this.sees('star'),
          drops: this.sees('drops'),
          orb: this.sees('orb'),
          gate: this.sees('gate'),
        },
      },
      this.given,
    );
    if (due && this.guide.show(due)) this.given.add(due);
    else if (due) this.given.add(due);
  }

  private inReach(): boolean {
    const f = this.flight;
    const id = this.o.scene.frame?.eligible ?? -1;
    return f.outcome === null && id >= 0 && !f.isUsed(id);
  }

  private leave(outcome: 'gate' | 'dead'): void {
    const { flight } = this;
    this.labels.clear();
    if (outcome === 'dead') {
      this.phase = 'wreck';
      this.wait = TUNING.wreck;
      return;
    }
    this.hud.root.classList.add('off');
    // Past the last rung there is nothing left to win: the run ends at this gate.
    if (flight.leave().rungs >= RUNGS.length) {
      this.phase = 'won';
      this.wait = TUNING.won;
      this.o.sound.stars(3);
      return;
    }
    this.phase = 'between';
    this.wait = TUNING.between;
    this.cards.between(flight.stars, flight.entry, flight.w, flight.gate.name);
    this.o.sound.stars(flight.stars);
  }

  private next(): void {
    const { flight } = this;
    if (flight.outcome === 'dead') {
      this.phase = 'end';
      this.hud.root.classList.add('off');
      this.runs++;
      this.cards.lost(flight.leave());
      return;
    }
    this.run = flight.leave();
    if (this.phase === 'won') {
      this.phase = 'end';
      this.runs++;
      this.cards.won(this.run, flight.maxHull, this.best);
      this.best = Math.min(this.best ?? this.run.seconds, this.run.seconds);
      return;
    }
    void this.enter();
  }

  /** Readout, screen words and sound for one thing that happened. */
  private react(c: Cue): void {
    const { hud, o, flight } = this;
    const at = o.scene.project(flight.curr.x, flight.curr.y);
    const { sound } = o;
    switch (c.type) {
      case 'max':
        sound.max();
        break;
      case 'grab':
        sound.grab();
        break;
      case 'stage':
        sound.stage(c.stage);
        this.input.rumble(0, 0.35, 45);
        break;
      case 'release': {
        const gain = c.to - c.from;
        const strength = slingStrength(gain);
        sound.release(strength, c.max && c.inWindow);
        if (gain <= 0.004) break;
        this.input.rumble(0.25 + 0.75 * strength, 0.5 * strength, 90 + 130 * strength);
        this.sinceSling = 0;
        hud.jump(strength);
        const small = rungsCrossed(c.to) > 0 || strength < 0.6;
        // The number that climbed above the world is the one that comes off.
        const from = this.gainAt;
        hud.pop(small ? 'small' : 'gain', formatChange(c.from, c.to), from.x, from.y);
        if (c.max) hud.pop('max', 'MAX SLING', from.x, from.y - 0.07);
        break;
      }
      case 'snap':
        sound.snap();
        this.input.rumble(0.8, 1, 260);
        hud.dropGhost();
        hud.shatter(`SNAPPED ${formatChange(flight.lost, flight.w)}`, at.x, at.y - 0.12);
        this.quiet = 0;
        break;
      case 'hit':
        sound.hit();
        this.input.rumble(1, 1, 320);
        hud.hit();
        this.quiet = 0;
        hud.pop('loss', formatChange(c.from, c.to), at.x, at.y - 0.1);
        this.hitStop = TUNING.hitStop;
        break;
      case 'pickup': {
        sound.pickup(c.kind);
        this.pulse[c.kind] = 1;
        const amount = Math.max(1, Math.round(c.amount));
        hud.popPickup(c.kind, amount, at.x + (c.kind === 'fuel' ? -0.08 : 0.08), at.y);
        break;
      }
      case 'boost':
        sound.boost();
        this.pulse.boost = 1;
        break;
      case 'rung':
        sound.rung(c.index);
        hud.showRung(c.index);
        break;
      case 'dead':
        sound.dead();
        break;
      default:
    }
  }

  /** Diameter of the flown circle in shares of the picture's height, 0 off the line. */
  circleShare(): number {
    const { frame } = this.o.scene;
    if (!frame || !this.flight.isHeld) return 0;
    return (2 * this.flight.curr.tRadius) / frame.viewHeight;
  }

  /** Draws this instant. `dt` is the wall time since the last drawing. Tests skip the GPU's part of most frames. */
  draw(dt: number, isShown = true): void {
    const { flight: f, hud, o } = this;
    const moving = this.isFrozen || this.isPaused ? 0 : dt;
    const isCard = this.isPaused || this.phase === 'start' || this.phase === 'end';
    this.status.update(this.input.pads, isCard, o.sound.isMuted);
    for (const kind of ['fuel', 'boost'] as const)
      this.pulse[kind] = Math.max(0, this.pulse[kind] - moving * TUNING.pulseFade);
    const info = {
      alpha: this.phase === 'fly' ? Math.min(1, this.accumulator / DT) : 1,
      dt: moving,
      time: this.time,
    };
    o.scene.show(f.prev, f.curr, this.picture(), this.cues, info);
    this.cues = [];
    this.drawGain();
    hud.root.classList.toggle('bare', this.phase === 'look');
    if (isShown) o.renderer.render({ ...info, dt });
    hud.update(
      {
        w: f.w,
        promise: f.promise,
        stage: f.hold?.stage ?? null,
        hull: f.hull,
        maxHull: f.maxHull,
        starMarks: f.starMarks,
        stars: f.stars,
        showStars: this.shows('gate'),
        nextStop: f.gate.name,
        time: this.runs > 0 ? formatTime(this.run.seconds + f.seconds) : null,
      },
      moving,
    );
    if (this.phase === 'look') this.labels.update(this.sights(), 0, 0);
    else if (this.phase === 'fly' && !this.isFrozen) this.labels.update(this.things(), moving);
    o.sound.frame({
      w: f.w,
      hold: f.hold,
      isFlying: this.phase === 'fly' && !this.isFrozen && !this.isPaused,
    });
  }

  /** What the hold has won so far, above the held world, where the eyes are. */
  private drawGain(): void {
    const { flight: f, hud, o } = this;
    const { frame } = o.scene;
    const world = frame?.bodies[f.curr.tBody];
    if (!frame || !world || !f.hold || f.promise === null || f.isUsed(f.curr.tBody)) {
      hud.gain(null);
      return;
    }
    const at = o.scene.project(world.x, world.y);
    this.gainAt = { x: at.x, y: at.y - world.radius / frame.viewHeight - TUNING.gainLift };
    const change = formatChange(f.w, f.promise);
    const { stage, max } = f.hold;
    hud.gain({ text: max ? `MAX ${change}` : change, stage, isMax: max, ...this.gainAt });
  }

  private picture(): Picture {
    const { flight: f, pulse } = this;
    const fuel: Meter = { ...f.fuel, pulse: pulse.fuel };
    const boost: Meter = { ...f.boost, pulse: pulse.boost };
    return {
      hold: f.hold,
      course: f.course,
      fuel: this.shows('fuel') ? fuel : null,
      boost: this.shows('orb') ? boost : null,
      boosting: pulse.boost > 0.5,
      // From the first picture of a system on, so that the camera starts there instead of travelling.
      isOverview: this.phase === 'look' || (this.phase === 'loading' && !this.cards.isFlyingStart),
      stun: f.curr.stun,
      invuln: f.curr.invuln,
      hull: f.hull / Math.max(1, f.maxHull),
      next: f.next,
      gate: f.gate,
      route: this.phase === 'look' ? f.route() : null,
      rocks: f.rocks(),
      ghosts: this.phase === 'look' ? f.rocks(this.lookTime % TUNING.ghost) : null,
      used: f.used,
    };
  }

  /* ---------- places on the screen ---------- */

  /** A circle of the stage in shares of the screen, `ry` measured on its height. */
  private circle(spot: Spot): { x: number; y: number; r: number } | null {
    const { flight, o } = this;
    const frame = o.scene.frame;
    if (!frame) return null;
    const { spec, curr } = flight;
    const placed = (x: number, y: number, r: number) => ({
      ...o.scene.project(x, y),
      r: r / frame.viewHeight,
    });
    const body = (id: number, r: number) => {
      const at = frame.bodies[id];
      return at ? placed(at.x, at.y, r) : null;
    };
    switch (spot) {
      case 'world': {
        const id = frame.eligible >= 0 ? frame.eligible : flight.next;
        const world = spec.bodies[id];
        return world?.anchor ? body(id, world.anchor.ringRadius) : null;
      }
      case 'star': {
        const hot = spec.bodies.find((b) => b.heat);
        return hot?.heat ? body(hot.id, hot.heat.radius) : null;
      }
      case 'drops':
      case 'orb': {
        const kind = spot === 'orb' ? 'boost' : 'fuel';
        const left = spec.pickups.filter((p) => p.kind === kind && !curr.pickupTaken[p.id]);
        let best: { x: number; y: number; r: number } | null = null;
        let nearest = Number.POSITIVE_INFINITY;
        for (const p of left) {
          const [x = 0, y = 0] = frame.pickupAt(p.id);
          const d = Math.hypot(x - curr.x, y - curr.y);
          if (d >= nearest) continue;
          nearest = d;
          best = placed(x, y, spot === 'orb' ? 5 : 8);
        }
        return best;
      }
      case 'gate': {
        const { bearing } = flight.gate;
        const r = spec.radius;
        return placed(r * Math.sin(bearing), r * Math.cos(bearing), 0.11 * frame.viewHeight);
      }
      // The ring that burns down, the number in it and the arrow that leaves it.
      case 'hold':
        return body(
          curr.tBody,
          TUNING.holdLight * (spec.bodies[curr.tBody]?.anchor?.ringRadius ?? 0),
        );
      default:
        return null;
    }
  }

  private sees(spot: Spot): boolean {
    const at = this.circle(spot);
    if (!at) return false;
    const m = TUNING.seen;
    return at.x > m && at.x < 1 - m && at.y > 0.26 && at.y < 1 - m;
  }

  private target(spot: Spot): Target | null {
    const { ui, scene } = this.o;
    const width = ui.clientWidth;
    const height = ui.clientHeight;
    const box = (el: HTMLElement): Target => {
      const r = el.getBoundingClientRect();
      const from = ui.getBoundingClientRect();
      return { x: r.left - from.left, y: r.top - from.top, w: r.width, h: r.height };
    };
    if (spot === 'number') return box(this.hud.number);
    if (spot === 'ladder') return box(this.hud.ladder);
    if (spot === 'fuelArc' || spot === 'boostArc') {
      const frame = scene.frame;
      if (!frame) return null;
      const at = scene.project(frame.ship.x, frame.ship.y);
      const r = (2.6 * frame.shipRadius * height) / frame.viewHeight;
      const left = spot === 'fuelArc';
      const x = at.x * width + (left ? -r : 0.5 * r);
      return { x, y: at.y * height - 0.8 * r, w: 0.5 * r, h: 1.6 * r };
    }
    const at = this.circle(spot);
    if (!at) return null;
    const r = Math.min(at.r, TUNING.mostLight) * height;
    return { x: at.x * width - r, y: at.y * height - r, w: 2 * r, h: 2 * r, round: true };
  }

  /** Things that carry a one-word label. */
  private things(): Named[] {
    const { flight } = this;
    const { system } = this.run;
    const out: Named[] = [];
    const add = (id: string, label: string, spot: Spot, lift: number) => {
      const at = this.circle(spot);
      if (at)
        out.push({
          id: `${system}-${id}`,
          label,
          kind: label.toLowerCase(),
          x: at.x,
          y: at.y - at.r * lift,
        });
    };
    if (!flight.hold) {
      add('drops', 'FUEL', 'drops', 0.5);
      add('orb', 'BOOST', 'orb', 0.8);
    }
    add('star', 'HOT', 'star', 0.8);
    const rock = this.rockSpot();
    if (rock)
      out.push({ id: `${system}-rock`, label: 'ROCK', kind: 'rock', x: rock.x, y: rock.y - 0.03 });
    add('gate', 'GATE', 'gate', 1);
    return out;
  }

  /** The look around names what the player cannot know by its shape, every time. */
  private sights(): Named[] {
    const { flight, o } = this;
    const { frame } = o.scene;
    if (!frame) return [];
    const out: Named[] = [];
    const add = (label: string, kind: string, at: { x: number; y: number } | null, lift = 0) => {
      if (at) out.push({ id: `look-${kind}`, label, kind, x: at.x, y: at.y - lift });
    };
    const star = this.circle('star');
    add('HOT', 'hot', star, star?.r);
    add('ROCKS', 'rock', this.rockSpot(), 0.03);
    add(`GATE to ${flight.gate.name}`, 'gate', this.circle('gate'), -0.09);
    return out;
  }
  /** The belt rock nearest to the ship. */
  private rockSpot(): { x: number; y: number } | null {
    const { x, y } = this.flight.curr;
    const away = (r: { x: number; y: number }) => Math.hypot(r.x - x, r.y - y);
    const near = this.flight.rocks().sort((a, b) => away(a) - away(b))[0];
    return near ? this.o.scene.project(near.x, near.y) : null;
  }
}
