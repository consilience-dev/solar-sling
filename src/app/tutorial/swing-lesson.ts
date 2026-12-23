import type { LessonLineId, LessonNoteId } from '@/content';
import type {
  BodySpec,
  BodyState,
  GameEvent,
  ReleasePreview,
  TransitInput,
  TransitSimApi,
  TransitState,
} from '@/contracts';
import { C_SU, DT, SHIP_RADIUS_SU, ShipMode } from '@/contracts';
import type { Control } from '@/ui/tutorial/model';
import { promptBuilder, type Show } from './lesson';
import {
  canGrab,
  distanceTo,
  interceptBearing,
  lootAround,
  lootRadius,
  type Pass,
  pilotReel,
  releaseShare,
  ringsAhead,
  type Swing,
  type SwingGoal,
  solveSwing,
  steerToward,
} from './pilot';

const TUNING = {
  /** Seconds before the ring at which a swing is announced. Retries start here. */
  grabLead: 1.2,
  /** Pace of time while the player decides to anchor, and while a card about the held line is read. */
  slowPace: 0.5,
  /** Seconds of announcement that run at full pace before time slows. */
  slowAfter: 0.4,
  /** Swings missed before the ghost line is drawn, and before Zib flies the swing. */
  ghostAfter: 1,
  demoAfter: 3,
  /** A try without any key pressed counts this much: whoever is not playing sees the demo sooner. */
  idleWeight: 2,
  /** Share of the best gain at which the card says to let go. A little above what is accepted. */
  nowShare: 0.73,
  /** Seconds a step may take before the crew helps out. */
  stepSeconds: 22,
  /** Turn, rad, for which the card lets the player feel the spin before it asks for the release. */
  feelSweep: 1.2 * Math.PI,
  /** No more than this share of the line's limit goes to that, so that a short line leaves time to let go. */
  feelShare: 0.4,
  /** Pieces of loot that make a sweep. A shorter arc counts when it is swept whole. */
  sweepCount: 5,
  /** Letting go matters more than loot after this turn, rad, or this share of the line's limit. */
  lootSweep: 2.8 * Math.PI,
  lootShare: 0.65,
  /** Real seconds a verdict stays on the card. */
  noteSeconds: 2.6,
  /** Seconds after the player's last steering before the navigator holds the course again. */
  steerHandover: 0.5,
  /** Distances to pass the bodies at, su. */
  firstMiss: 10,
  secondMiss: 14,
  /** The star is passed at this multiple of its ring. */
  clearOf: 1.4,
  /** Closer to the landmark than this the course is settled, su. */
  skimSettled: 20,
  /** The navigator leaves this much fuel for the player. */
  fuelReserve: 15,
  /** Beyond its ring by this factor and going away, a body has been missed. */
  missedAt: 1.05,
};

const STEPS = ['coast', 'swing', 'steer', 'sweep', 'medal', 'exit'] as const;
type Step = (typeof STEPS)[number];
/** Where the lesson goes on when not even the crew can fly a step here. */
const SKIP_TO: Record<Step, Step | null> = {
  coast: 'steer',
  swing: 'steer',
  steer: 'medal',
  sweep: 'medal',
  medal: 'exit',
  exit: null,
};
const CONTROL: Record<Step, Control | null> = {
  coast: null,
  swing: 'anchor',
  steer: 'steer',
  sweep: 'anchor',
  medal: null,
  exit: 'steer',
};
const card = promptBuilder(STEPS);
const body: BodyState = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };

interface Bodies {
  first: BodySpec;
  second: BodySpec;
  /** What the ship flies past on the way to the core: a planet with fuel to skim, or else the star. */
  landmark: BodySpec;
}

function sideOf(sim: TransitSimApi, s: TransitState, b: BodySpec): Pass['keep'] {
  const { x, y } = sim.bodyState(s.spec, b.id, s.t, body);
  const toRight = (x - s.x) * Math.cos(s.bearing) - (y - s.y) * Math.sin(s.bearing);
  return toRight > 0 ? 'right' : 'left';
}

/** The bodies the lesson uses, in the order the ship meets them, or null in a system that does not suit it. */
export function lessonBodies(sim: TransitSimApi, start: TransitState): Bodies | null {
  const met = ringsAhead(sim, start).filter((b) => b.kind === 'planet' && !b.scoop);
  const [first, second] = met;
  if (!first || !second) return null;
  const height = (b: BodySpec) => sim.bodyState(start.spec, b.id, start.t, body).y;
  const landmark = start.spec.bodies.find(
    (b) => b.scoop?.resource === 'fuel' && b.anchor && height(b) > height(second),
  );
  return { first, second, landmark: landmark ?? start.spec.bodies[0]! };
}

/**
 * The first trip, flown for real in the home system. Every step waits for the player. A missed swing takes the
 * ship back to just before it, so each try starts from the same place, and after a few misses the pilot shows how.
 */
export class SwingLesson {
  /** The line to draw behind the action, once the player has missed. */
  ghost: Swing | null = null;
  done = false;

  private step: Step = 'coast';
  private readonly checkpoint: TransitState;
  private readonly firstSide: Pass['keep'];
  private readonly preview: ReleasePreview = { w: 0, dw: 0, bearing: 0, wBest: 0, bearingBest: 0 };
  private misses = 0;
  private touched = false;
  /** True once the current try has offered a good release. */
  private wasGood = false;
  /** The card is calling for the release at this moment. */
  private isNow = false;
  private demo: Swing | null = null;
  /** Loot that this step asks for, what this try collected, and whether the player was sent back for it. */
  private loot = 0;
  private collected = 0;
  private hasMissedLoot = false;
  private note: LessonNoteId | null = null;
  private noteTone: 'good' | 'bad' | 'neutral' = 'neutral';
  private noteLeft = 0;
  private steerQuiet = Number.POSITIVE_INFINITY;
  /** Distance to the target after the last tick, and whether the ship is on its way past the target. */
  private last = Number.POSITIVE_INFINITY;
  private isPassing = false;

  constructor(
    private readonly sim: TransitSimApi,
    private readonly bodies: Bodies,
    start: TransitState,
    private readonly show: Show,
  ) {
    this.firstSide = sideOf(sim, start, bodies.first);
    this.checkpoint = sim.clone(start);
    this.publish(start);
  }

  /**
   * Time runs at half pace until the anchor holds, while there is something to learn on the line, and as long
   * as the card calls for the release: a beginner needs a moment to react. The simulation itself is untouched.
   */
  pace(s: TransitState): number {
    if (!this.isSwing) return 1;
    if (s.mode !== ShipMode.Free) {
      const line = this.line(s);
      return line === 'spin' || line === 'reel' || this.isNow ? TUNING.slowPace : 1;
    }
    return s.t - this.checkpoint.t < TUNING.slowAfter ? 1 : TUNING.slowPace;
  }

  /** Completes the player's input: the navigator holds the course, or the pilot flies the whole step. */
  input(s: TransitState, out: TransitInput): void {
    if (out.anchor || out.steer !== 0 || out.reel) this.touched = true;
    if (this.demo) {
      const tick = s.tick - this.checkpoint.tick;
      out.anchor = tick >= this.demo.engage && tick < this.demo.release;
      out.steer = 0;
      out.boost = false;
      out.reel = pilotReel(s, this.demo.radius);
      return;
    }
    if (this.isLocked) {
      out.anchor = false;
      out.steer = 0;
    }
    // A press that comes early, or with two rings in reach, takes hold of the planet the card talks about.
    const isWaiting = this.isSwing && s.mode === ShipMode.Free;
    if (isWaiting && !canGrab(this.sim, s, this.target.id)) out.anchor = false;
    // Between swings a press must not catch the planet that was just used: it has no more speed to give.
    const { first, second } = this.bodies;
    const isUsed = [first, second].some((b) => canGrab(this.sim, s, b.id));
    if (!this.isSwing && s.mode === ShipMode.Free && isUsed) out.anchor = false;
    this.steerQuiet = out.steer === 0 ? this.steerQuiet + DT : 0;
    if (out.steer !== 0 || s.mode !== ShipMode.Free) return;
    if (s.res.fuel < TUNING.fuelReserve && !this.isLocked) return;
    if (this.steerQuiet < TUNING.steerHandover && !this.isLocked) return;
    const bearing = this.course(s);
    if (bearing !== null) out.steer = steerToward(s, bearing);
  }

  /** Every frame, in real seconds: verdicts must stay readable however fast the game runs. */
  frame(seconds: number): void {
    this.noteLeft = Math.max(0, this.noteLeft - seconds);
    if (this.noteLeft === 0) this.note = null;
  }

  /** Call after each tick. Returns true when it took the ship back in time. */
  after(s: TransitState): boolean {
    this.countLoot(s);
    const rewound = this.advance(s);
    this.publish(s);
    return rewound;
  }

  private get isSwing(): boolean {
    return this.step === 'swing' || this.step === 'sweep';
  }

  /** Between swings: the navigator has taken the wheel, because the ship was getting nowhere. */
  private isLocked = false;

  private get target(): BodySpec {
    if (this.step === 'coast' || this.step === 'swing') return this.bodies.first;
    if (this.step === 'steer' || this.step === 'sweep') return this.bodies.second;
    return this.bodies.landmark;
  }

  private goal(s: TransitState): SwingGoal {
    const { first, second, landmark } = this.bodies;
    if (this.step === 'swing')
      return {
        body: first.id,
        minSweep: this.feelSweep(s),
        radius: null,
        leave: (at) => this.passBearing(at, second),
      };
    return {
      body: second.id,
      minSweep: 0,
      radius: lootRadius(lootAround(s, second.id)),
      leave: (at) => this.passBearing(at, landmark),
    };
  }

  /** The course the navigator holds, or null to fly straight on. */
  private course(s: TransitState): number | null {
    if (this.step === 'exit') {
      const exits = s.spec.exitBearings;
      const nearest = [...exits].sort((a, b) => Math.abs(a) - Math.abs(b))[0];
      return nearest ?? 0;
    }
    // Too close to correct without swerving, or already past.
    const distance = distanceTo(this.sim, s, this.target.id);
    const limit = this.step === 'medal' ? TUNING.skimSettled : this.ring(s, this.target);
    if (distance < limit || this.isPassing) return null;
    return this.passBearing(s, this.target);
  }

  private passBearing(s: TransitState, target: BodySpec): number {
    const { first, second } = this.bodies;
    // The first planet stays on the side where the ship finds it. Later ones pass on the left, so that a swing
    // around them leads toward the core.
    const keep = target === first ? this.firstSide : 'left';
    const miss =
      target === first
        ? TUNING.firstMiss
        : target === second
          ? TUNING.secondMiss
          : this.landmarkMiss(s, target);
    return interceptBearing(this.sim, s, { body: target.id, miss, keep });
  }

  /** Through the middle of what can be scooped, or well clear of the heat. */
  private landmarkMiss(s: TransitState, { scoop, radius, ...b }: BodySpec): number {
    if (!scoop) return (b.anchor?.ringRadius ?? radius) * s.stats.anchorRingMul * TUNING.clearOf;
    const closest = Math.max(scoop.inner, radius + 2 * SHIP_RADIUS_SU);
    return (closest + scoop.outer) / 2;
  }

  private ring(s: TransitState, b: BodySpec): number {
    return b.anchor!.ringRadius * s.stats.anchorRingMul;
  }

  private advance(s: TransitState): boolean {
    const { events } = s;
    if (events.some((e) => e.type === 'collision')) return this.retry(s, 'bump');
    const leftEarly = s.outcome !== null && this.step !== 'exit' && this.step !== 'medal';
    if (leftEarly) return this.retry(s, 'strayed');

    // A swing that took long is still judged by how it ends.
    const isJudged = events.some((e) => e.type === 'tetherRelease');
    const isLate =
      !isJudged && s.mode === ShipMode.Free && s.t - this.checkpoint.t > TUNING.stepSeconds;
    if (isLate && this.step !== 'exit' && this.step !== 'medal') return this.retry(s, 'strayed');
    if (isLate) this.isLocked = true;

    const target = this.target;
    const distance = distanceTo(this.sim, s, target.id);
    const receding = distance > this.last;
    this.isPassing = this.isSwing ? receding : this.step === 'medal' && this.isPast(s, target);
    this.last = distance;
    const isClose = distance - this.ring(s, target) < TUNING.grabLead * C_SU * Math.tanh(s.w);

    switch (this.step) {
      case 'coast':
      case 'steer':
        if (s.mode === ShipMode.Free && isClose && !receding)
          this.begin(this.step === 'coast' ? 'swing' : 'sweep', s);
        return false;
      case 'swing':
      case 'sweep':
        return this.advanceSwing(s, receding, distance);
      case 'medal': {
        if (events.some((e) => e.type === 'scoop')) {
          if (this.note !== 'tankFilled') this.say('tankFilled', 'good');
        }
        if (s.mode === ShipMode.Free && this.isPassing) this.begin('exit', s);
        if (s.outcome !== null) this.done = true;
        return false;
      }
      case 'exit':
        if (s.outcome !== null) this.done = true;
        return false;
    }
  }

  /** Closer to the core than the landmark and out of its ring. */
  private isPast(s: TransitState, landmark: BodySpec): boolean {
    const isAbove = s.y > this.sim.bodyState(s.spec, landmark.id, s.t, body).y;
    return isAbove && distanceTo(this.sim, s, landmark.id) > this.ring(s, landmark);
  }

  private advanceSwing(s: TransitState, receding: boolean, distance: number): boolean {
    const release = s.events.find((e) => e.type === 'tetherRelease');
    if (release) return this.judge(s, release);
    if (s.mode === ShipMode.Tethered) return false;
    const missed = receding && distance > this.ring(s, this.target) * TUNING.missedAt;
    return missed ? this.retry(s, 'missedRing') : false;
  }

  private judge(s: TransitState, release: Extract<GameEvent, { type: 'tetherRelease' }>): boolean {
    const isGood = release.quality === 'good' || release.quality === 'perfect';
    // Whatever the pilot shows counts, and so does a swing around the right planet that worked.
    if (this.demo || (isGood && release.body === this.target.id)) {
      const first = this.step === 'swing';
      const { hasSwept } = this;
      // Loot is worth one more try, not two: from then on a good release is enough.
      if (!first && !hasSwept && !this.demo && !this.hasMissedLoot) {
        this.hasMissedLoot = true;
        return this.retry(s, 'missedLoot');
      }
      const hadLoot = this.loot > 0;
      this.begin(first ? 'steer' : 'medal', s);
      this.say(first ? 'good' : hasSwept && hadLoot ? 'sweptLoot' : 'goodAgain', 'good');
      return false;
    }
    return this.retry(s, release.forced || this.wasGood ? 'tooLate' : 'tooEarly');
  }

  /** Enough loot collected in this try, or none there to collect. */
  private get hasSwept(): boolean {
    return this.collected >= this.loot;
  }

  private countLoot(s: TransitState): void {
    for (const e of s.events)
      if (e.type === 'pickup' && s.spec.pickups[e.id]?.body === this.target.id) this.collected++;
  }

  private begin(step: Step, s: TransitState): void {
    this.step = step;
    this.misses = 0;
    this.ghost = null;
    this.demo = null;
    this.isLocked = false;
    const loot = lootAround(s, this.target.id);
    const radius = lootRadius(loot);
    this.loot = Math.min(TUNING.sweepCount, loot.filter((p) => p.r === radius).length);
    this.startTry();
    this.sim.copyInto(this.checkpoint, s);
  }

  private startTry(): void {
    this.collected = 0;
    this.touched = false;
    this.wasGood = false;
    this.last = Number.POSITIVE_INFINITY;
    this.isPassing = false;
  }

  private retry(s: TransitState, note: LessonNoteId): boolean {
    // Even with the crew flying it does not work out.
    if (this.demo || this.isLocked) return this.skipStep(s);
    this.misses += this.touched ? 1 : TUNING.idleWeight;
    this.sim.copyInto(s, this.checkpoint);
    s.events.length = 0;
    this.startTry();
    this.say(note, 'bad');
    if (!this.isSwing) this.isLocked = this.misses >= TUNING.demoAfter;
    if (this.isSwing && this.misses >= TUNING.ghostAfter) this.ghost ??= this.solve(s);
    if (this.isSwing && this.misses >= TUNING.demoAfter) {
      if (!this.ghost) return this.skipStep(s);
      this.demo = this.ghost;
      this.say('watch', 'neutral');
    }
    return true;
  }

  /** The swing the card asks for, or else any swing around that planet. */
  private solve(s: TransitState): Swing | null {
    const goal = this.goal(s);
    return (
      solveSwing(this.sim, s, goal) ??
      solveSwing(this.sim, s, { ...goal, minSweep: 0, radius: null })
    );
  }

  /** Goes back to before the step and on to the next one, so that the rest of the lesson is still taught. */
  private skipStep(s: TransitState): boolean {
    const next = SKIP_TO[this.step];
    if (!next) {
      this.done = true;
      return false;
    }
    this.sim.copyInto(s, this.checkpoint);
    s.events.length = 0;
    this.note = null;
    this.begin(next, s);
    return true;
  }

  private say(note: LessonNoteId, tone: 'good' | 'bad' | 'neutral'): void {
    this.note = note;
    this.noteTone = tone;
    this.noteLeft = TUNING.noteSeconds;
  }

  private publish(s: TransitState): void {
    if (this.done) {
      this.show(null);
      return;
    }
    const line = this.line(s);
    let now = false;
    if (
      (line === 'release' || line === 'releaseCore') &&
      s.tSweep >= this.feelSweep(s) &&
      this.sim.releasePreview(s, this.preview)
    ) {
      now = releaseShare(s, this.preview) >= TUNING.nowShare;
      this.wasGood ||= now;
    }
    this.isNow = now;
    const isShown = this.demo !== null || this.isLocked;
    const note = isShown ? 'watch' : now ? 'now' : this.note;
    this.show(
      card(this.step, {
        line,
        note,
        tone: isShown ? 'neutral' : now ? 'good' : note ? this.noteTone : 'neutral',
        control: isShown ? null : line === 'reel' ? 'reel' : CONTROL[this.step],
        now: now && !isShown,
      }),
    );
  }

  private feelSweep(s: TransitState): number {
    return Math.min(TUNING.feelSweep, s.stats.maxTetherAngle * TUNING.feelShare);
  }

  private line(s: TransitState): LessonLineId {
    const isTethered = s.mode === ShipMode.Tethered;
    switch (this.step) {
      case 'swing':
        if (!isTethered) return 'grab';
        return s.tSweep < this.feelSweep(s) ? 'spin' : 'release';
      case 'sweep': {
        if (!isTethered) return this.loot > 0 ? 'grabLoot' : 'grab';
        const limit = Math.min(TUNING.lootSweep, s.stats.maxTetherAngle * TUNING.lootShare);
        const hasTime = s.tSweep < limit;
        return hasTime && !this.hasSwept ? 'reel' : 'releaseCore';
      }
      default:
        return this.step;
    }
  }
}
