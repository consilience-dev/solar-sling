import type { LessonLineId, LessonNoteId } from '@/content';
import type {
  BodySpec,
  GameEvent,
  ReleasePreview,
  SystemSpec,
  TransitInput,
  TransitSimApi,
  TransitState,
} from '@/contracts';
import { C_SU, DT, SHIP_RADIUS_SU, ShipMode } from '@/contracts';
import type { Control } from '@/ui/tutorial/model';
import { promptBuilder, type Show } from './lesson';
import {
  distanceTo,
  interceptBearing,
  isInReach,
  lootAround,
  lootRadius,
  type Pass,
  reelToward,
  releaseShare,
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
  nowShare: 0.8,
  /** Seconds a step may take before the crew helps out. */
  stepSeconds: 22,
  /** Turn, rad, for which the card lets the player feel the spin before it asks for the release. */
  feelSweep: 0.8 * Math.PI,
  /** Pieces of loot that make a sweep. */
  sweepCount: 3,
  /** Share of the line's limit after which letting go matters more than loot. */
  lootUntil: 0.65,
  /** Real seconds a verdict stays on the card. */
  noteSeconds: 2.6,
  /** Seconds after the player's last steering before the navigator holds the course again. */
  steerHandover: 0.5,
  /** Distances to pass the bodies at, su. */
  firstMiss: 10,
  secondMiss: 14,
  /** Closer to the giant than this the course is settled, su. */
  skimSettled: 20,
  /** The navigator leaves this much fuel for the player. */
  fuelReserve: 15,
  /** Beyond its ring by this factor and going away, a body has been missed. */
  missedAt: 1.05,
};

const STEPS = ['coast', 'swing', 'steer', 'sweep', 'medal', 'exit'] as const;
type Step = (typeof STEPS)[number];
const CONTROL: Record<Step, Control | null> = {
  coast: null,
  swing: 'anchor',
  steer: 'steer',
  sweep: 'anchor',
  medal: null,
  exit: 'steer',
};
const card = promptBuilder(STEPS);

interface Bodies {
  first: BodySpec;
  second: BodySpec;
  giant: BodySpec | null;
}

/** The bodies the lesson uses, in the order the ship meets them, or null in a system that does not suit it. */
export function lessonBodies(spec: SystemSpec): Bodies | null {
  const planets = spec.bodies.filter((b) => b.kind === 'planet' && b.anchor && b.orbit);
  const giant = planets.find((b) => b.scoop) ?? null;
  // The home system puts one spare planet close to the star. The ship meets the next two.
  const [first, second] = planets.filter((b) => b !== giant).slice(-2);
  return first && second ? { first, second, giant } : null;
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
  private readonly preview: ReleasePreview = { w: 0, dw: 0, bearing: 0, wBest: 0, bearingBest: 0 };
  private misses = 0;
  private touched = false;
  /** True once the current try has offered a good release. */
  private wasGood = false;
  private demo: Swing | null = null;
  /** Loot around the target when the try began, and whether the player has been sent back for it. */
  private loot = 0;
  /** Distance of the arc of loot that the card points at, as it was when the try began. */
  private arc: number | null = null;
  private hasMissedLoot = false;
  private note: LessonNoteId | null = null;
  private noteTone: 'good' | 'bad' | 'neutral' = 'neutral';
  private noteLeft = 0;
  private steerQuiet = Number.POSITIVE_INFINITY;
  /** Distance to the target after the last tick, and whether it was growing. */
  private last = Number.POSITIVE_INFINITY;
  private isPassing = false;

  constructor(
    private readonly sim: TransitSimApi,
    private readonly bodies: Bodies,
    start: TransitState,
    private readonly show: Show,
  ) {
    this.checkpoint = sim.clone(start);
    this.publish(start);
  }

  /**
   * Time runs at half pace until the anchor holds and while there is something to learn on the line. The release
   * comes at full speed. The simulation itself is untouched.
   */
  pace(s: TransitState): number {
    if (!this.isSwing) return 1;
    if (s.mode !== ShipMode.Free) {
      const line = this.line(s);
      return line === 'spin' || line === 'reel' ? TUNING.slowPace : 1;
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
      const { radius } = this.demo;
      out.reel = s.mode === ShipMode.Tethered && radius !== null ? reelToward(s, radius) : 0;
      return;
    }
    // The lesson is about one planet. A line thrown before its ring is reached could catch another one.
    if (this.isSwing && s.mode === ShipMode.Free && !isInReach(this.sim, s, this.target.id))
      out.anchor = false;
    if (this.isLocked) {
      out.anchor = false;
      out.steer = 0;
    }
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
    return this.bodies.giant ?? this.bodies.second;
  }

  private goal(s: TransitState): SwingGoal {
    const { first, second, giant } = this.bodies;
    if (this.step === 'swing')
      return {
        body: first.id,
        minSweep: TUNING.feelSweep,
        radius: null,
        leave: (at) => this.passBearing(at, second),
      };
    return {
      body: second.id,
      minSweep: 0,
      radius: lootRadius(lootAround(s, second.id)),
      leave: (at) => (giant ? this.passBearing(at, giant) : 0),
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
    const { first, second, giant } = this.bodies;
    const miss: Record<number, number> = {
      [first.id]: TUNING.firstMiss,
      [second.id]: TUNING.secondMiss,
    };
    if (giant?.scoop) {
      const closest = Math.max(giant.scoop.inner, giant.radius + 2 * SHIP_RADIUS_SU);
      miss[giant.id] = (closest + giant.scoop.outer) / 2;
    }
    // Coreward is to the right of the ship at the first planet and to the left of it afterwards.
    const keep: Pass['keep'] = target === first ? 'right' : 'left';
    return interceptBearing(this.sim, s, { body: target.id, miss: miss[target.id]!, keep });
  }

  private ring(s: TransitState, b: BodySpec): number {
    return b.anchor!.ringRadius * s.stats.anchorRingMul;
  }

  /** Still in reach of the first planet: an anchor thrown for the second one would catch the first again. */
  private isHeldBack(s: TransitState): boolean {
    const { first } = this.bodies;
    return this.step === 'steer' && isInReach(this.sim, s, first.id);
  }

  private advance(s: TransitState): boolean {
    const { events } = s;
    if (events.some((e) => e.type === 'collision')) return this.retry(s, 'bump');
    const leftEarly = s.outcome !== null && this.step !== 'exit' && this.step !== 'medal';
    if (leftEarly) return this.retry(s, 'strayed');

    const isLate = s.mode === ShipMode.Free && s.t - this.checkpoint.t > TUNING.stepSeconds;
    if (isLate && this.step !== 'exit' && this.step !== 'medal') return this.retry(s, 'strayed');
    if (isLate) this.isLocked = true;

    const target = this.target;
    const distance = distanceTo(this.sim, s, target.id);
    const receding = distance > this.last;
    this.isPassing = receding;
    this.last = distance;
    const isClose = distance - this.ring(s, target) < TUNING.grabLead * C_SU * Math.tanh(s.w);

    switch (this.step) {
      case 'coast':
      case 'steer':
        if (s.mode === ShipMode.Free && isClose && !receding && !this.isHeldBack(s))
          this.begin(this.step === 'coast' ? 'swing' : 'sweep', s);
        return false;
      case 'swing':
      case 'sweep':
        return this.advanceSwing(s, receding, distance);
      case 'medal': {
        if (events.some((e) => e.type === 'scoop')) {
          if (this.note !== 'tankFilled') this.say('tankFilled', 'good');
        }
        const isPast = receding && distance > this.ring(s, target);
        if (s.mode === ShipMode.Free && isPast) this.begin('exit', s);
        if (s.outcome !== null) this.done = true;
        return false;
      }
      case 'exit':
        if (s.outcome !== null) this.done = true;
        return false;
    }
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
      const hasSwept = this.hasSwept(s);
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
  private hasSwept(s: TransitState): boolean {
    const taken = this.loot - lootAround(s, this.target.id).length;
    return taken >= Math.min(TUNING.sweepCount, this.loot);
  }

  private begin(step: Step, s: TransitState): void {
    this.step = step;
    this.misses = 0;
    this.ghost = null;
    this.demo = null;
    this.isLocked = false;
    const loot = lootAround(s, this.target.id);
    this.loot = loot.length;
    this.arc = lootRadius(loot);
    this.startTry();
    this.sim.copyInto(this.checkpoint, s);
  }

  private startTry(): void {
    this.touched = false;
    this.wasGood = false;
    this.last = Number.POSITIVE_INFINITY;
    this.isPassing = false;
  }

  private retry(s: TransitState, note: LessonNoteId): boolean {
    // Even with the crew flying it does not work out, so this system is not one to learn in.
    if (this.demo || this.isLocked) {
      this.done = true;
      return false;
    }
    this.misses += this.touched ? 1 : TUNING.idleWeight;
    this.sim.copyInto(s, this.checkpoint);
    s.events.length = 0;
    this.startTry();
    this.say(note, 'bad');
    if (!this.isSwing) this.isLocked = this.misses >= TUNING.demoAfter;
    if (this.isSwing && this.misses >= TUNING.ghostAfter)
      this.ghost ??= solveSwing(this.sim, s, this.goal(s));
    if (this.isSwing && this.misses >= TUNING.demoAfter) {
      this.demo = this.ghost;
      this.done = this.demo === null;
      this.say('watch', 'neutral');
    }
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
      this.sim.releasePreview(s, this.preview)
    ) {
      now = releaseShare(s, this.preview) >= TUNING.nowShare;
      this.wasGood ||= now;
    }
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

  private line(s: TransitState): LessonLineId {
    const isTethered = s.mode === ShipMode.Tethered;
    switch (this.step) {
      case 'swing':
        if (!isTethered) return 'grab';
        return s.tSweep < TUNING.feelSweep ? 'spin' : 'release';
      case 'sweep': {
        if (!isTethered) return this.loot > 0 ? 'grabLoot' : 'grab';
        const hasTime = s.tSweep < s.stats.maxTetherAngle * TUNING.lootUntil;
        // A full arc is the point of the lesson, even though a part of it is enough to pass.
        const arc = lootAround(s, this.target.id).filter((p) => p.r === this.arc);
        return hasTime && arc.length > 0 ? 'reel' : 'releaseCore';
      }
      default:
        return this.step;
    }
  }
}
