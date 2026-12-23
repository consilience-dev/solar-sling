import { DT, type GameRenderer } from '@/contracts';
import { createGuide, type GuideHandle, type Target } from '@/ui/guide';
import { newRun } from '../sim';
import type { ProtoSystem, RunState } from '../types';
import { edgeMarks, edgePlace, GATE } from '../view/edge';
import { slingStrength } from '../view/effects';
import { formatChange, RUNGS, rungsCrossed } from '../view/ladder';
import type { Cue, Picture } from '../view/picture';
import type { SlingScene } from '../view/scene';
import { Arc } from './arc';
import { hasArrived } from './arrivals';
import { Cards, formatTime } from './cards';
import { Flight } from './flight';
import { Hud } from './hud';
import { type Command, Input } from './input';
import { Knobs } from './knobs';
import { Labels, type Named } from './labels';
import { Awake, toggleFullscreen } from './screen';
import type { Sound } from './sound';
import { PadStatus } from './status';
import { makeTour, type Spot, stopsOf } from './tour';

const TUNING = {
  maxFrame: 0.1,
  /** Seconds the stars are shown between two systems. */
  between: 2,
  mostLight: 0.46,
  /** A smaller loss of rapidity than this is not worth a number. */
  felt: 0.02,
  /** The gain stands above the held ring, by this share of the height, and never under the readout. */
  gainLift: 0.045,
  gainTop: 0.27,
  /** "MAX SLING" stands this much above the number. */
  maxLift: 0.07,
  /** Out of the gate past the last rung, before the card that says so. */
  won: 0.9,
  /** From a wreck to the same system once more, s. */
  wreck: 0.7,
  /** The world stands still for this long after a hit. */
  hitStop: 0.07,
  /** The boost flame burns this long after a press, s. */
  flame: 0.25,
  /** The names of the arcs and the prompt, in ship radii from the ship. */
  arcName: 2.6,
  prompt: 3.4,
  /** Where the tour shows the wall, rad from the gate. */
  wallAt: 1.7,
  /** Lights of the tour, as shares of the picture's height. */
  light: { gate: 0.11, wall: 0.13, ship: 0.09 },
  /** From the ship to "YOU" beside it, in shares of the width and of the height. */
  you: [0.038, 0.014] as const,
  /** From the gate's mark at the edge to its word, as a share of the height. */
  markName: 0.035,
  hotName: 0.24,
  /** The word WALL stands this far along the wall from where the ship is, as a share of the height. */
  wallName: 0.2,
  /** Worlds marked at the edge at a time. */
  marks: 2,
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
  makeSystem(index: number, seed: number, rungs: number): ProtoSystem;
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
  private readonly tour = makeTour(() => this.input.names);
  private readonly knobs = new Knobs();
  private readonly arcs = { fuel: new Arc(), boost: new Arc() };
  private readonly hud: Hud;
  private readonly labels: Labels;
  private readonly cards: Cards;
  private readonly status: PadStatus;
  private readonly awake = new Awake();
  private isPaused = false;
  /** Finished runs of this session, and the shortest time of those that won. */
  private runs = 0;
  private best: number | null = null;
  /** Stops of the tour that are still to come in this system. */
  private stops: Spot[] = [];
  private isTourOver = false;
  private taught = false;
  /** The run is flown with fuel to steer. Chosen on the start card. */
  private hasEngine = false;
  private hasSteered = false;
  private hasBoosted = false;
  /** What is drawn now. */
  private shownPicture: Picture | null = null;
  private flame = 0;
  private accumulator = 0;
  private hitStop = 0;
  /** Real seconds in the look around. */
  private lookTime = 0;
  /** Real seconds since the look around ended. */
  private sinceGo = 0;
  private wait = 0;
  /** Where the gain of the hold is, or last was, in shares of the screen. */
  private gainAt = { x: 0.5, y: 0.5 };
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
      lessons: this.tour,
      skipKey: () => this.input.names.skip,
      target: (name) => this.target(name as Spot),
      onFreeze: () => {},
      onResume: (_id, skipped) => {
        if (skipped) this.skipTour();
      },
    });
    this.cards = new Cards(
      o.ui,
      () => this.input.names,
      () => this.begin(),
      () => this.pause(false),
      this.knobs,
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
    if (this.isPaused || this.phase === 'start' || this.phase === 'end') {
      if (what === 'hold') this.cards.press();
      return true;
    }
    if (this.guide.active) {
      // A key ends the stop by itself.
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

  /** Only a flight can be paused: the look around stands still by itself. */
  private pause(isPaused: boolean): void {
    if (isPaused === this.isPaused || this.phase !== 'fly') return;
    this.isPaused = isPaused;
    this.o.sound.freeze(isPaused);
    this.labels.clear();
    if (isPaused) this.cards.pause();
    else {
      this.sinceGo = 0;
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

  /** Nothing is explained from here on: the player's wish, a second run, or a test that asks for it. */
  skipTour(): void {
    this.isTourOver = true;
    this.stops = [];
    this.guide.skipAll();
  }

  private build(): Flight {
    const system = this.o.makeSystem(this.run.system, this.seed, this.run.rungs);
    return new Flight(system, this.run);
  }

  private begin(): void {
    this.o.sound.start();
    this.o.sound.freeze(false);
    this.o.canvas.focus();
    if (this.taught) {
      this.skipTour();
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
    this.hasEngine = this.cards.options.hasEngine;
    this.knobs.setEngine(this.hasEngine);
    await this.enter();
  }

  private async enter(): Promise<void> {
    this.flight = this.build();
    this.phase = 'loading';
    this.labels.clear();
    this.hitStop = 0;
    await this.o.scene.load(this.flight.spec);
    this.settle();
    this.hud.root.classList.remove('off');
    this.phase = 'look';
    this.stops = this.isTourOver
      ? []
      : stopsOf(this.run.system, this.hasEngine).filter((s) => this.can(s));
    if (this.cards.options.isFlyingStart) this.go();
    else if (this.stops.length === 0) this.cards.look();
    else this.cards.hide();
  }

  /** The readout and the clock as they are at the start of a flight. */
  private settle(): void {
    const { flight } = this;
    this.accumulator = 0;
    this.hitStop = 0;
    this.flame = 0;
    this.cues = [];
    this.arcs.fuel.reset(flight.fuel.level);
    this.arcs.boost.reset(flight.boost.level);
    this.hud.reset(flight.w);
  }

  /** The same system, as it was entered. The clock of the run goes on. */
  private retry(): void {
    this.run = this.flight.leave();
    this.flight = new Flight(this.flight.system, this.run);
    this.o.scene.cut();
    this.settle();
    this.hud.wrecked();
    this.sinceGo = 0;
    this.phase = 'fly';
  }

  /** A stop needs its thing on this board. */
  private can(spot: Spot): boolean {
    return this.target(spot) !== null;
  }

  private has(thing: Parameters<typeof hasArrived>[0]): boolean {
    return hasArrived(thing, this.run.system, this.hasEngine);
  }

  /** Real seconds pass: the world flies unless it is stopped. */
  advance(seconds: number): void {
    const dt = Math.min(seconds, TUNING.maxFrame);
    this.input.poll();
    this.cards.frame(dt);
    this.awake.want(this.phase !== 'start' && this.phase !== 'end' && !this.isPaused);
    if (this.isPaused) return;
    this.guide.frame(dt);
    if (this.phase === 'look' && !this.guide.active && this.stops.length > 0) {
      this.guide.show(this.stops.shift()!);
    } else if (this.phase === 'look' && !this.guide.active && !this.cards.isOpen) this.cards.look();
    this.time += dt;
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
    while (this.accumulator >= DT && this.phase === 'fly') {
      this.accumulator -= DT;
      this.tick();
    }
  }

  /** One tick of the rules. */
  tick(): void {
    const { flight } = this;
    if (this.phase !== 'fly') return;
    const input = this.input.read();
    if (input.steer !== 0 && !flight.isHeld) this.hasSteered = true;
    const cues = flight.step(input);
    for (const c of cues) this.react(c);
    this.cues.push(...cues);
    this.log.push(...cues);
    if (flight.outcome) this.leave(flight.outcome);
  }

  /** A press now would grab a world that still pays. */
  inReach(): boolean {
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
    this.cards.between(
      flight.stars,
      flight.entry,
      flight.w,
      flight.hasLostStar ? 'A hit cost you the third star.' : `On to ${flight.gate.name}`,
    );
    this.o.sound.stars(flight.stars);
  }

  private next(): void {
    const { flight } = this;
    if (flight.outcome === 'dead') {
      this.retry();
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
        hud.jump(strength);
        const small = rungsCrossed(c.to) > 0 || strength < 0.6;
        // The number that climbed above the world is the one that comes off.
        const from = {
          x: this.gainAt.x,
          y: Math.max(TUNING.gainTop + TUNING.maxLift, this.gainAt.y),
        };
        hud.pop(small ? 'small' : 'gain', formatChange(c.from, c.to), from.x, from.y);
        if (c.max) hud.pop('max', 'MAX SLING', from.x, from.y - TUNING.maxLift);
        break;
      }
      case 'snap':
        sound.snap();
        this.input.rumble(0.8, 1, 260);
        hud.dropGhost();
        hud.popBeside('loss', `SNAPPED ${formatChange(flight.lost, flight.w)}`, at);
        break;
      case 'hit': {
        sound.hit();
        this.input.rumble(1, 1, 320);
        hud.hit();
        // What it took of each. At the slowest there is no speed left to lose.
        const cost = [
          c.hull ? 'HULL -1' : '',
          c.from - c.to > TUNING.felt ? formatChange(c.from, c.to) : '',
        ];
        if (cost.some(Boolean)) hud.popBeside('loss', cost.filter(Boolean).join('  '), at);
        this.hitStop = TUNING.hitStop;
        break;
      }
      case 'pickup':
        this.arcs[c.kind].expect();
        hud.popPickup(c.kind, Math.max(1, Math.round(c.amount)), at);
        break;
      case 'full':
        hud.popBeside(c.kind, `${c.kind.toUpperCase()} FULL`, at);
        break;
      case 'boost':
        sound.boost();
        this.flame = TUNING.flame;
        this.hasBoosted = true;
        this.arcs.boost.pulse = 1;
        hud.popBeside('boost', `BOOST ${formatChange(c.from, c.to)}`, at);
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
    const moving = this.isPaused ? 0 : dt;
    const isCard = this.isPaused || this.phase === 'start' || this.phase === 'end';
    this.status.update(this.input.pads, isCard, o.sound.isMuted);
    for (const kind of ['fuel', 'boost'] as const)
      if (this.arcs[kind].update(f[kind].level, moving)) o.sound.pickup(kind);
    this.flame = Math.max(0, this.flame - moving);
    const info = {
      alpha: this.phase === 'fly' ? Math.min(1, this.accumulator / DT) : 1,
      dt: moving,
      time: this.time,
    };
    this.shownPicture = this.picture();
    o.scene.show(f.prev, f.curr, this.shownPicture, this.cues, info, dt);
    this.cues = [];
    this.drawGain();
    this.drawPrompt();
    // The whole system takes the whole height, but for the stop that shows the readout.
    const stop = this.guide.active;
    const isWhole = (this.phase === 'look' && stop !== 'number') || this.isPaused;
    hud.root.classList.toggle('bare', isWhole);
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
        showStars: this.run.system > 0,
        showHull: this.has('hull'),
        boost: this.has('boost')
          ? { charges: this.arcs.boost.level * f.boost.parts, most: f.boost.parts }
          : null,
        ship: this.shipAt(),
        nextStop: f.gate.name,
        time: this.runs + this.run.wrecks > 0 ? formatTime(this.run.seconds + f.seconds) : null,
      },
      moving,
    );
    if (this.phase === 'look' || this.isPaused) this.labels.update(this.sights(), 0);
    else if (this.phase === 'fly') this.labels.update(this.things());
    o.sound.frame({
      w: f.w,
      hold: f.hold,
      isFlying: this.phase === 'fly' && !this.isPaused,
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
    // Clear of the ship, which swings close to the world in the end.
    const ring = f.spec.bodies[f.curr.tBody]!.anchor?.ringRadius ?? world.radius;
    const top = at.y - ring / frame.viewHeight - TUNING.gainLift;
    this.gainAt = { x: at.x, y: Math.max(TUNING.gainTop, top) };
    const change = formatChange(f.w, f.promise);
    const { stage, max } = f.hold;
    hud.gain({ text: max ? `MAX ${change}` : change, stage, isMax: max, ...this.gainAt });
  }

  private shipAt(): { x: number; y: number } {
    const { frame } = this.o.scene;
    return frame ? this.o.scene.project(frame.ship.x, frame.ship.y) : { x: 0.5, y: 0.5 };
  }

  /** The ship's radius as a share of the picture's height. */
  private get shipSize(): number {
    const { frame } = this.o.scene;
    return frame ? frame.shipRadius / frame.viewHeight : 0;
  }

  /** One or two words at the ship, with their key, until the player knows them. */
  private drawPrompt(): void {
    const { flight: f, hud } = this;
    const { names } = this.input;
    let ask: { text: string; key: string } | null = null;
    if (this.phase === 'fly' && !this.isPaused && !f.outcome) {
      const { hold } = f;
      const isHome = this.run.system === 0;
      if (hold && f.course.isGood && (hold.max || hold.isLast)) {
        if (isHome) ask = { text: 'LET GO', key: names.hold };
      } else if (hold) {
        if (this.has('boost') && !this.hasBoosted && f.boost.level > 0)
          ask = { text: 'BOOST', key: names.boost };
      } else if (this.inReach()) {
        if (isHome) ask = { text: 'HOLD', key: names.hold };
      } else if (f.curr.stun <= 0 && f.fuel.level > 0 && !this.hasSteered && !f.course.isGood) {
        if (this.has('engine')) ask = { text: 'STEER', key: names.steer };
      }
    }
    const at = this.shipAt();
    hud.prompt(ask && { ...ask, x: at.x, y: at.y + TUNING.prompt * this.shipSize });
  }

  /** The nearest worlds that still pay and are out of the picture. */
  private marked(): number[] {
    const { frame } = this.o.scene;
    if (!frame || !this.cards.options.hasMarkers) return [];
    const { flight } = this;
    const worlds = flight.worlds();
    // In a hold from the held world, so that the marks stand as still as the picture.
    const { x, y } = flight.isHeld ? worlds[flight.curr.tBody]! : flight.curr;
    const away = (w: { x: number; y: number }) => Math.hypot(w.x - x, w.y - y);
    return worlds
      .filter((w) => !w.isSpent && edgePlace(frame, w.x, w.y))
      .sort((a, b) => away(a) - away(b))
      .slice(0, TUNING.marks)
      .map((w) => w.id);
  }

  private picture(): Picture {
    const { flight: f, arcs } = this;
    const { fuel, boost } = arcs;
    return {
      hold: f.hold,
      course: f.course,
      fuel: this.has('engine') ? { ...f.fuel, level: fuel.level, pulse: fuel.pulse } : null,
      boost: this.has('boost') ? { ...f.boost, level: boost.level, pulse: boost.pulse } : null,
      boosting: this.flame > 0,
      // From the first picture of a system on, so that the camera starts there instead of travelling.
      isOverview:
        this.phase === 'look' ||
        this.isPaused ||
        (this.phase === 'loading' && !this.cards.options.isFlyingStart),
      stun: f.curr.stun,
      invuln: f.curr.invuln,
      hull: f.hull / Math.max(1, f.maxHull),
      next: f.next,
      ways: f.ways,
      isWalled: this.has('wall'),
      marked: this.marked(),
      gateMark: this.cards.options.hasMarkers ? f.gateAt : null,
      gate: f.gate,
      route: this.phase === 'look' ? f.route() : null,
      rocks: f.rocks(),
      ghosts: this.phase === 'look' ? f.rocks(this.lookTime % TUNING.ghost) : null,
      used: f.used,
    };
  }

  /* ---------- places on the screen ---------- */

  /** A circle of the stage in shares of the screen, `ry` measured on its height. */
  private circle(spot: Spot | 'star'): { x: number; y: number; r: number } | null {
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
      case 'ship':
        return { ...this.shipAt(), r: TUNING.light.ship };
      case 'wall': {
        // A stretch of it far from the gate, on the side where the ship is not.
        const side = Math.sin(Math.atan2(curr.x, curr.y) - flight.gate.bearing) > 0 ? -1 : 1;
        const angle = flight.gate.bearing + side * TUNING.wallAt;
        const r = spec.radius;
        return placed(
          r * Math.sin(angle),
          r * Math.cos(angle),
          TUNING.light.wall * frame.viewHeight,
        );
      }
      case 'rocks': {
        const at = this.rockSpot();
        return at && { ...at, r: TUNING.light.gate };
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
        return placed(
          r * Math.sin(bearing),
          r * Math.cos(bearing),
          TUNING.light.gate * frame.viewHeight,
        );
      }
      default:
        return null;
    }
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
    if (spot === 'hull') return box(this.hud.hullBox);
    if (spot === 'boosts') return box(this.hud.boostBox);
    if (spot === 'fuelArc') {
      const frame = scene.frame;
      if (!frame) return null;
      const at = scene.project(frame.ship.x, frame.ship.y);
      const r = (2.6 * frame.shipRadius * height) / frame.viewHeight;
      return { x: at.x * width - r, y: at.y * height - 0.8 * r, w: 0.5 * r, h: 1.6 * r };
    }
    const at = this.circle(spot);
    if (!at) return null;
    const r = Math.min(at.r, TUNING.mostLight) * height;
    return { x: at.x * width - r, y: at.y * height - r, w: 2 * r, h: 2 * r, round: true };
  }

  /** Every thing that is there, with its word. */
  private sights(): Named[] {
    const { flight } = this;
    const out: Named[] = [];
    const add = (kind: string, label: string, spot: Spot | 'star', lift = 1) => {
      const at = this.circle(spot);
      if (at) out.push({ id: `all-${kind}`, label, kind, x: at.x, y: at.y - at.r * lift });
    };
    const stop = this.guide.active;
    if (stop !== 'fuelArc') {
      const { x, y } = this.shipAt();
      const [dx, dy] = TUNING.you;
      out.push({ id: 'all-you', label: 'YOU', kind: 'you', x: x + dx, y: y + dy });
    }
    add('world', 'WORLD', 'world');
    add('hot', 'HOT', 'star');
    add('gate', `GATE to ${flight.gate.name}`, 'gate', -0.85);
    if (this.has('wall')) add('wall', 'WALL', 'wall', 0.3);
    if (this.has('rocks')) add('rock', 'ROCKS', 'rocks', 0.3);
    if (this.has('drops')) add('fuel', 'FUEL', 'drops');
    if (this.has('boost')) add('boost', 'BOOST', 'orb');
    return out;
  }

  /** The same in flight, where only what is near has its word. */
  private things(): Named[] {
    const { flight: f, o } = this;
    const { frame } = o.scene;
    if (!frame) return [];
    const out: Named[] = [];
    const add = (kind: string, label: string, at: { x: number; y: number } | null, lift = 0) => {
      if (at) out.push({ id: kind, label, kind, x: at.x, y: at.y - lift });
    };
    const star = this.circle('star');
    // Its word stays on it while its top is out of the picture.
    if (star && star.y + star.r > TUNING.hotName)
      add('hot', 'HOT', { x: star.x, y: Math.max(TUNING.hotName, star.y - star.r * 0.8) });
    if (this.has('rocks')) add('rock', 'ROCKS', this.rockSpot(), 0.03);
    const marks = this.shownPicture ? edgeMarks(frame, this.shownPicture) : [];
    for (const { id, x, y, angle } of marks) {
      const at = o.scene.project(x, y);
      // Under the mark, or over it at the bottom of the picture.
      const lift = angle < 0 ? TUNING.markName : -2 * TUNING.markName;
      const [kind, label] = id === GATE ? ['gate', 'GATE'] : ['mark', 'WORLD'];
      out.push({ id: `mark ${id}`, kind, label, x: at.x, y: at.y - lift });
    }
    if (!marks.some((m) => m.id === GATE)) {
      const gate = this.circle('gate');
      add('gate', 'GATE', gate, gate?.r);
    }
    if (this.has('wall')) add('wall', 'WALL', this.wallSpot(), -0.03);
    if (!f.hold && this.has('drops')) add('drop', 'FUEL', this.circle('drops'), 0.04);
    if (!f.hold && this.has('boost')) add('orb', 'BOOST', this.circle('orb'), 0.045);
    const ship = this.shipAt();
    // Shares of the width, from a size in shares of the height.
    const side = (TUNING.arcName * this.shipSize * frame.view.halfHeight) / frame.view.halfWidth;
    if (this.has('engine')) add('fuel arc', 'FUEL', { x: ship.x - side, y: ship.y });
    if (this.has('boost')) add('boost arc', 'BOOST', { x: ship.x + side, y: ship.y });
    return out;
  }

  /** The wall where it is nearest to the ship, unless that is the gate. */
  private wallSpot(): { x: number; y: number } | null {
    const { curr, gate, spec } = this.flight;
    const { frame } = this.o.scene;
    // Beside the ship's own place, so that a hit does not cover the word.
    const along = (TUNING.wallName * (frame?.viewHeight ?? 0)) / spec.radius;
    const ship = Math.atan2(curr.x, curr.y);
    const bearing = ship + (Math.sin(ship - gate.bearing) > 0 ? along : -along);
    if (Math.cos(bearing - gate.bearing) > Math.cos(gate.half * 1.5)) return null;
    return this.o.scene.project(spec.radius * Math.sin(bearing), spec.radius * Math.cos(bearing));
  }

  /** The belt rock nearest to the ship. */
  private rockSpot(): { x: number; y: number } | null {
    const { x, y } = this.flight.curr;
    const away = (r: { x: number; y: number }) => Math.hypot(r.x - x, r.y - y);
    const near = this.flight.rocks().sort((a, b) => away(a) - away(b))[0];
    return near ? this.o.scene.project(near.x, near.y) : null;
  }
}
