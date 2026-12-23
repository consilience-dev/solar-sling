import type { LessonLineId } from '@/content';
import type { CruiseState } from '@/contracts';
import { C_CU } from '@/contracts';
import type { Control } from '@/ui/tutorial/model';
import { promptBuilder, type Show } from './lesson';

const TUNING = {
  /** Seconds of flight ahead at which gas and rings are pointed out. */
  gasAhead: 7,
  ringsAhead: 9,
  gapAhead: 9,
  /** Gas further to the side than this, as a share of its distance, is not worth pointing out. */
  gasSpread: 0.35,
  /** Real seconds from here on. The heading counts as on target within this cosine after `minSeconds`. */
  onTarget: 0.995,
  minSeconds: 3,
  /** A step that nobody answers ends after this long. */
  maxSeconds: 9,
  /** A field is shown until the ship is through it, but no longer than this. */
  maxGapSeconds: 14,
  /** The rings are spread along the approach, so they get more time. */
  maxRingSeconds: 14,
};

const STEPS = ['steer', 'wisps', 'dodge', 'gap', 'rings'] as const;
type Step = (typeof STEPS)[number];
const card = promptBuilder(STEPS);

const CARDS: Record<Step, { line: LessonLineId; control: Control }> = {
  steer: { line: 'flightSteer', control: 'flightSteer' },
  wisps: { line: 'wisps', control: 'flightSteer' },
  dodge: { line: 'dodge', control: 'dodge' },
  gap: { line: 'gap', control: 'flightSteer' },
  rings: { line: 'rings', control: 'flightSteer' },
};

const LONGEST: Record<Step, number> = {
  steer: TUNING.maxSeconds,
  wisps: TUNING.maxSeconds,
  dodge: TUNING.maxSeconds,
  gap: TUNING.maxGapSeconds,
  rings: TUNING.maxRingSeconds,
};

/**
 * The first flight between stars. Nothing here can hold the player up: each step ends when it is done or when
 * its time is over. Rings and fields of rock take priority because they come when they come.
 */
export class FlightLesson {
  done = false;
  private readonly left = new Set<Step>(STEPS);
  private step: Step | null = null;
  private shownFor = 0;

  constructor(private readonly show: Show) {}

  /** Every frame, in real seconds. */
  frame(seconds: number): void {
    this.shownFor += seconds;
  }

  after(s: CruiseState): void {
    if (this.done) return;
    if (this.step && (this.isDone(this.step, s) || this.isOver(this.step))) this.finish(this.step);
    if (s.outcome !== null) this.left.clear();
    const next = this.next(s);
    if (next !== this.step) {
      this.step = next;
      this.shownFor = 0;
    }
    if (this.left.size === 0) this.done = true;
    this.show(
      this.step && !this.done
        ? card(this.step, { ...CARDS[this.step], step: STEPS.length - this.left.size })
        : null,
    );
  }

  private finish(step: Step): void {
    this.left.delete(step);
    this.step = null;
  }

  private next(s: CruiseState): Step | null {
    if (this.left.has('rings') && secondsToRings(s) < TUNING.ringsAhead) {
      this.left.clear();
      this.left.add('rings');
      return 'rings';
    }
    if (this.left.has('gap') && gapAhead(s)) return 'gap';
    if (this.step) return this.step;
    if (this.left.has('steer')) return 'steer';
    if (this.left.has('wisps') && this.gasIsAhead(s)) return 'wisps';
    return this.left.has('dodge') ? 'dodge' : null;
  }

  private isOver(step: Step): boolean {
    return this.shownFor > LONGEST[step];
  }

  private isDone(step: Step, s: CruiseState): boolean {
    const { events } = s;
    switch (step) {
      case 'steer':
        return this.shownFor > TUNING.minSeconds && headsForTarget(s);
      case 'wisps':
        return events.some((e) => e.type === 'pickup');
      case 'dodge':
        return events.some((e) => e.type === 'dodge');
      case 'gap':
        return !gapAhead(s);
      case 'rings':
        return events.some((e) => e.type === 'ringPass');
    }
  }

  private gasIsAhead(s: CruiseState): boolean {
    return s.leg.pickups.some((p) => {
      if (p.kind !== 'fuel' || s.pickupTaken[p.id]) return false;
      const ahead = p.z - s.z;
      if (ahead <= 0 || ahead > forwardSpeed(s) * TUNING.gasAhead) return false;
      return Math.hypot(p.x - s.x, p.y - s.y) < ahead * TUNING.gasSpread;
    });
  }
}

/** Coreward speed of the ship, cu/s. */
export function forwardSpeed(s: CruiseState): number {
  const { speedFloor } = s.balance.cruise;
  return C_CU * (speedFloor + (1 - speedFloor) * Math.tanh(s.w)) * s.nz;
}

function headsForTarget(s: CruiseState): boolean {
  const target = s.leg.destinations.find((d) => d.nodeId === s.targetNode);
  if (!target) return true;
  const dx = target.x - s.x;
  const dy = target.y - s.y;
  const dz = s.leg.length - s.z;
  return (s.nx * dx + s.ny * dy + s.nz * dz) / Math.hypot(dx, dy, dz) > TUNING.onTarget;
}

/** True while a field with a marked gap is close ahead, or around the ship. */
function gapAhead(s: CruiseState): boolean {
  const reach = forwardSpeed(s) * TUNING.gapAhead;
  return (s.leg.landmarks ?? []).some(({ gap, x, y, radius }) => {
    const near = Math.min(gap.az, gap.bz);
    const far = Math.max(gap.az, gap.bz);
    if (s.z > far || near - s.z > reach) return false;
    // Fields off to the side are somebody else's problem.
    const ahead = Math.max(0, near - s.z) / s.nz;
    return Math.hypot(s.x + s.nx * ahead - x, s.y + s.ny * ahead - y) < radius;
  });
}

function secondsToRings(s: CruiseState): number {
  const target = s.leg.destinations.find((d) => d.nodeId === s.targetNode);
  const z = target?.rings[2];
  return z === undefined ? Number.POSITIVE_INFINITY : (z - s.z) / forwardSpeed(s);
}
