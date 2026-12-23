import { GUIDE_LINES, type GuideLineId } from '@/content';
import type {
  CruiseState,
  GameEvent,
  ReleasePreview,
  ResourceKind,
  TransitInput,
  TransitSimApi,
  TransitState,
} from '@/contracts';
import { ShipMode } from '@/contracts';
import type { PanelName, Stop, Subject } from '@/ui/tutorial/model';
import { forwardSpeed } from './flight-lesson';
import { canGrab } from './pilot';
import type { Candidate, TagWord } from './tags';

/** One thing to learn. The order in `LESSONS` decides which goes first when two come up together. */
export const LESSON_IDS = [
  'hold',
  'letGo',
  'speed',
  'hit',
  'boostUse',
  'rock',
  'steer',
  'fuel',
  'boost',
  'scrap',
  'snacks',
  'exotic',
  'cards',
  'shop',
  'route',
] as const;
export type LessonId = (typeof LESSON_IDS)[number];

const TUNING = {
  /** Seconds of play between two lessons. The first swing teaches three things in a row and does not wait. */
  gapSeconds: 3,
  /** The line has to have swung this far before letting go is taught, rad. */
  minSweep: 3.5,
  /** Letting go is taught at a moment this close to the best one, and only when it wins something. */
  goodShare: 0.85,
  minGain: 0.05,
  /** A poor hold has no such moment. From this sweep on, rad, any gain will do. */
  patience: 9,
  /** The first world comes after 2 seconds. A ship without it by now, seconds, has steered past it. */
  missedSeconds: 6,
  /** Rocks are taught this many seconds before they arrive: late enough to matter, early enough to dodge. */
  rockSeconds: { from: 0.7, to: 1.6 },
  /** A pickup is explained when it is this large a share of the screen height, or nearer than this. */
  nearSu: 70,
  nearCu: 240,
  /** Part of the picture in which something can be pointed at. */
  view: { left: 0.18, right: 0.82, top: 0.3, bottom: 0.8 },
  /** The flight has to be under way before it is explained, seconds. */
  settleSeconds: 1,
};

/** Counters that are on screen from the start. The rest of them appear with their lesson. */
export const ALWAYS_SHOWN: readonly PanelName[] = ['speed', 'hull', 'place', 'route'];

const REVEALS: Partial<Record<LessonId, readonly PanelName[]>> = {
  fuel: ['fuel'],
  boost: ['boost'],
  boostUse: ['boost'],
  scrap: ['cargo', 'scrap', 'purse'],
  exotic: ['cargo', 'exotic', 'purse'],
  rock: ['dodge'],
  cards: ['purse', 'cargo', 'stars'],
  shop: ['purse', 'cargo', 'scrap'],
};

export function shownPanels(taught: ReadonlySet<LessonId>): ReadonlySet<PanelName> {
  return new Set([...ALWAYS_SHOWN, ...[...taught].flatMap((id) => REVEALS[id] ?? [])]);
}

const line = (id: GuideLineId, subject: Subject | null, until: Stop['until'] = 'next'): Stop => ({
  ...GUIDE_LINES[id],
  subject,
  until,
});
/** In the open middle of the picture, where no panel lies over it. */
function isClear({ x, y, r }: Candidate): boolean {
  const { left, right, top, bottom } = TUNING.view;
  return x > left && x < right && y - r / 2 > top && y < bottom;
}

const panel = (name: PanelName): Subject => ({ kind: 'panel', name });

/** What a pickup lesson says: first about the thing, then about where it is counted. */
const PICKUP: Partial<
  Record<TagWord, { lesson: LessonId; kind: ResourceKind; stops: (subject: Subject) => Stop[] }>
> = {
  FUEL: {
    lesson: 'fuel',
    kind: 'fuel',
    stops: (it) => [line('fuel', it), line('fuelGauge', panel('fuel'))],
  },
  BOOST: {
    lesson: 'boost',
    kind: 'boost',
    stops: (it) => [line('boost', it), line('boostGauge', panel('boost'))],
  },
  SCRAP: {
    lesson: 'scrap',
    kind: 'scrap',
    stops: (it) => [line('scrap', it), line('scrapGauge', panel('cargo'))],
  },
  SNACKS: { lesson: 'snacks', kind: 'snacks', stops: (it) => [line('snacks', it)] },
  EXOTIC: { lesson: 'exotic', kind: 'exotic', stops: (it) => [line('exotic', it)] },
};

export interface GuideRecord {
  has(id: LessonId): boolean;
  add(id: LessonId): void;
}

/**
 * Watches the first run and stops the game when something matters for the first time. Every lesson is given
 * once, on its own, and never while the ship hangs on the line unless the line is what it is about.
 */
export class Guide {
  private sinceLast = TUNING.gapSeconds;
  /** The line was lost before letting go was taught, so holding on is offered once more, with these words. */
  private retry: 'holdAgain' | 'keepHolding' | null = null;
  /** The first system as the ship came in, to go back to when it flies past the first world. */
  private entry: TransitState | null = null;
  /** The ship was taken back, so it flies straight to the world this time. */
  private isSteady = false;
  /** How far the ship swings, or swung last, on its line, rad. */
  private sweep = 0;
  private preview: ReleasePreview = { w: 0, dw: 0, bearing: 0, wBest: 0, bearingBest: 0 };
  private visible: readonly Candidate[] = [];

  constructor(
    private readonly sim: TransitSimApi,
    private readonly taught: GuideRecord,
    private readonly stop: (stops: readonly Stop[]) => void,
  ) {}

  /** Seconds of play, not counting the time the game stood still. */
  frame(seconds: number): void {
    this.sinceLast += seconds;
  }

  enterStage(): void {
    this.visible = [];
    this.entry = null;
    this.isSteady = false;
  }

  /** What is in the picture right now. */
  see(candidates: readonly Candidate[]): void {
    this.visible = candidates;
  }

  /** Before each step. The crew steers after a miss, or the player could miss again and again. */
  readTransit(input: TransitInput): void {
    if (this.isSteady && this.wants('hold')) input.steer = 0;
  }

  /** Returns true when the ship went back to the start of the first system. */
  afterTransit(s: TransitState): boolean {
    if (this.wants('hold') && s.spec.nodeId === 0) {
      this.entry ??= this.sim.clone(s);
      const isMissed = s.outcome !== null || s.t > TUNING.missedSeconds;
      if (isMissed && !this.isSteady) {
        this.sim.copyInto(s, this.entry);
        s.events.length = 0;
        this.isSteady = true;
        this.stop([line('missed', null)]);
        return true;
      }
    }
    this.watchTransit(s);
    return false;
  }

  private watchTransit(s: TransitState): void {
    if (s.outcome !== null) return;
    this.noteRelease(s.events);
    if (s.mode === ShipMode.Tethered) this.sweep = s.tSweep;
    if ((this.wants('hold') || this.retry) && s.mode === ShipMode.Free) {
      // A press during the cooldown would do nothing, and nobody would learn why.
      if (s.cooldown > 0 || s.stun > 0) return;
      const body = s.spec.bodies.find((b) => canGrab(this.sim, s, b.id));
      if (!body) return;
      const id = this.retry ?? 'hold';
      this.retry = null;
      this.give('hold', line(id, { kind: 'body', id: body.id }, 'anchor'));
      return;
    }
    const isTied = s.mode === ShipMode.Tethered;
    if (isTied && this.wants('letGo')) {
      if (this.isGoodMoment(s)) this.give('letGo', line('letGo', { kind: 'release' }, 'letGo'));
      return;
    }
    if (this.wants('speed') && this.taught.has('letGo') && !isTied) {
      this.give('speed', line('speed', panel('speed')));
      return;
    }
    if (this.offerHit(s.events)) return;
    if (this.isResting) return;
    if (isTied) {
      if (this.wants('boostUse') && this.taught.has('boost') && s.res.boost >= 1)
        this.give('boostUse', line('boostUse', { kind: 'ship' }, 'boost'));
      return;
    }
    this.offerPickup(TUNING.nearSu);
  }

  /** Somebody who taps never gets to the lesson about letting go, unless the crew asks to hold on again. */
  private noteRelease(events: readonly GameEvent[]): void {
    if (!this.wants('letGo')) return;
    for (const e of events) {
      if (e.type !== 'tetherRelease') continue;
      // A lucky tap gains something too, so only a real swing counts.
      if (!e.forced && e.dw >= TUNING.minGain && this.sweep >= TUNING.minSweep) {
        // Nobody has to be told what they have just done well.
        this.taught.add('hold');
        this.taught.add('letGo');
        return;
      }
      if (e.forced) this.retry = 'holdAgain';
      else if (!this.wants('hold')) this.retry = 'keepHolding';
    }
  }

  afterCruise(s: CruiseState): void {
    if (s.outcome !== null) return;
    if (this.offerHit(s.events)) return;
    if (this.wants('rock') && s.dodgeCooldown <= 0) {
      const rock = this.rockAhead(s);
      if (rock >= 0) {
        this.give('rock', line('rock', { kind: 'hazard', index: rock }, 'dodge'));
        return;
      }
    }
    if (this.isResting || s.t < TUNING.settleSeconds) return;
    const canSeeGate = this.visible.some((c) => c.word === 'GATE' && isClear(c));
    if (this.wants('steer') && canSeeGate)
      this.give('steer', line('steer', { kind: 'gate' }, 'flightSteer'));
    else this.offerPickup(TUNING.nearCu);
  }

  /** A screen between two stages has opened. */
  openMenu(screen: 'cards' | 'shop' | 'route'): void {
    const subject = panel(screen === 'route' ? 'choices' : 'offers');
    if (this.wants(screen)) this.give(screen, line(screen, subject));
  }

  private get isResting(): boolean {
    return this.sinceLast < TUNING.gapSeconds;
  }

  private wants(id: LessonId): boolean {
    return !this.taught.has(id);
  }

  private give(id: LessonId, ...stops: readonly Stop[]): void {
    this.taught.add(id);
    this.sinceLast = 0;
    this.stop(stops);
  }

  private isGoodMoment(s: TransitState): boolean {
    const { preview } = this;
    if (s.tSweep < TUNING.minSweep || !this.sim.releasePreview(s, preview)) return false;
    if (s.tSweep > TUNING.patience) return preview.dw > 0;
    const best = preview.wBest - s.tWIn;
    return preview.dw >= TUNING.minGain && preview.dw >= TUNING.goodShare * best;
  }

  private offerHit(events: readonly GameEvent[]): boolean {
    if (!this.wants('hit') || !events.some((e) => e.type === 'damage' && e.hull > 0)) return false;
    this.give('hit', line('hit', panel('hull')));
    return true;
  }

  private offerPickup(near: number): void {
    let best: Candidate | null = null;
    for (const c of this.visible) {
      const lesson = PICKUP[c.word]?.lesson;
      if (!lesson || !this.wants(lesson) || c.distance > (best?.distance ?? near)) continue;
      if (isClear(c)) best = c;
    }
    const it = best && PICKUP[best.word];
    if (!best || !it) return;
    const id = Number(best.id.slice('pickup'.length));
    this.give(it.lesson, ...it.stops({ kind: 'pickup', id }));
  }

  /** Index of a rock in plain sight that the ship is about to hit, or -1. */
  private rockAhead(s: CruiseState): number {
    const { from, to } = TUNING.rockSeconds;
    const inSight = new Set(this.visible.filter(isClear).map((c) => c.id));
    return s.leg.hazards.findIndex((h, i) => {
      if (h.kind !== 'debris' || s.hazardFlag[i] || !inSight.has(`hazard${i}`)) return false;
      const ahead = h.z - s.z;
      const closing = ahead / forwardSpeed(s);
      if (closing < from || closing > to) return false;
      const x = s.x + (s.nx / s.nz) * ahead - (h.x + (h.vx ?? 0) * (s.t + closing));
      const y = s.y + (s.ny / s.nz) * ahead - (h.y + (h.vy ?? 0) * (s.t + closing));
      return Math.hypot(x, y) < 2 * h.radius;
    });
  }
}
