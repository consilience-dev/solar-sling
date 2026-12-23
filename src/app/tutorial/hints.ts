import type { HintId } from '@/content';
import type { BodyState, CruiseState, GameEvent, TransitSimApi, TransitState } from '@/contracts';
import { C_SU } from '@/contracts';
import { forwardSpeed } from './flight-lesson';

const TUNING = {
  /** Real seconds a hint stays up, and the least it gets when another one is waiting. */
  showSeconds: 6.5,
  waitingSeconds: 3.5,
  /** Quiet time between two hints. */
  gapSeconds: 0.4,
  /** Seconds of game time, which runs faster than the clock, before the ship reaches the heat, or something in flight, at which it is explained. */
  heatAhead: 4,
  flightAhead: 8,
  /** Extra width around the course within which something ahead matters, cu. */
  flightMargin: 60,
};

/** One hint at a time, the most urgent first, and none of them ever twice. */
export class HintQueue {
  current: HintId | null = null;
  private waiting: { id: HintId; urgency: number }[] = [];
  private age = 0;

  constructor(
    private readonly wasSeen: (id: HintId) => boolean,
    private readonly markSeen: (id: HintId) => void,
  ) {}

  /** `urgency` is the number of seconds until it matters. */
  offer(id: HintId, urgency: number): void {
    if (this.wasSeen(id) || this.waiting.some((w) => w.id === id)) return;
    this.waiting.push({ id, urgency });
    this.waiting.sort((a, b) => a.urgency - b.urgency);
  }

  /** Forgets what has not been shown yet. It will be offered again when it is next in sight. */
  clearWaiting(): void {
    this.waiting = [];
  }

  close(): void {
    this.clearWaiting();
    this.current = null;
    this.age = TUNING.gapSeconds;
  }

  /** Every frame, in real seconds. */
  frame(seconds: number): void {
    this.age += seconds;
    const limit = this.waiting.length > 0 ? TUNING.waitingSeconds : TUNING.showSeconds;
    if (this.current && this.age >= limit) {
      this.current = null;
      this.age = 0;
    }
    if (this.current || this.age < TUNING.gapSeconds) return;
    const next = this.waiting.shift();
    if (!next) return;
    this.current = next.id;
    this.age = 0;
    this.markSeen(next.id);
  }
}

type Offer = (id: HintId, urgency: number) => void;

const at: BodyState = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };

/** Seconds the ship needs to reach the edge of a zone around a body, flying straight at it. */
function secondsTo(sim: TransitSimApi, s: TransitState, body: number, reach: number): number {
  const b = sim.bodyState(s.spec, body, s.t, at);
  const distance = Math.hypot(b.x - s.x, b.y - s.y) - reach;
  return Math.max(0, distance / (C_SU * Math.tanh(s.w)));
}

/** Everything new in a system, offered as the ship enters, long before any of it can touch the ship. */
export function offerStageHints(sim: TransitSimApi, s: TransitState, offer: Offer): void {
  const { spec } = s;
  if (spec.archetype === 'sgrA') offer('finale', 0);
  if (spec.archetype === 'outpost') offer('kiosk', 0);
  for (const h of spec.hazards) offer(h.kind, secondsTo(sim, s, h.body, reachOf(h)));
  for (const b of spec.bodies) {
    if (b.collide === 'horizon') offer('horizon', secondsTo(sim, s, b.id, b.radius));
    if (b.decay) offer('spiral', secondsTo(sim, s, b.id, b.decay.iscoRadius));
    if (b.spin) offer('spin', secondsTo(sim, s, b.id, b.spin.zoneRadius));
  }
}

function reachOf(h: TransitState['spec']['hazards'][number]): number {
  switch (h.kind) {
    case 'beam':
    case 'jet':
      return h.length;
    case 'shell':
      return h.maxRadius;
    case 'flare':
      return Math.max(0, ...h.events.map((e) => e.range));
    case 'belt':
      return Math.max(0, ...h.rocks.map((r) => r.r + r.radius));
  }
}

/** Heat is everywhere, so it is explained when the ship first comes near it. */
export function offerHeatHint(sim: TransitSimApi, s: TransitState, offer: Offer): void {
  for (const { id, heat } of s.spec.bodies) {
    if (!heat) continue;
    const seconds = secondsTo(sim, s, id, heat.radius);
    if (seconds < TUNING.heatAhead) offer('heat', seconds);
  }
}

const FLIGHT_HINT = {
  dust: 'dust',
  darkCloud: 'darkCloud',
  rogue: 'flyby',
  debris: 'demolition',
} as const satisfies Record<CruiseState['leg']['hazards'][number]['kind'], HintId>;

/** Flow is only a reward, so it waits until the lesson is over. The rest is about not getting hurt. */
export function offerFlightHints(s: CruiseState, offer: Offer, withFlow = true): void {
  if (withFlow && s.flowActive) offer('flow', 0);
  const speed = forwardSpeed(s);
  s.leg.hazards.forEach((h, i) => {
    const ahead = h.z - s.z;
    if (ahead <= 0 || ahead > speed * TUNING.flightAhead || s.hazardFlag[i]) return;
    const reach = h.kind === 'rogue' ? h.flybyRadius : h.radius;
    const aside = Math.hypot(h.x - s.x - (s.nx / s.nz) * ahead, h.y - s.y - (s.ny / s.nz) * ahead);
    if (aside < reach + TUNING.flightMargin) offer(FLIGHT_HINT[h.kind], ahead / speed);
  });
}

/** Things that explain themselves best right after they happened. */
export function offerEventHints(events: readonly GameEvent[], offer: Offer): void {
  for (const e of events) {
    if (e.type === 'tetherOverheat') offer('overheat', 0);
    if (e.type === 'pickup' && e.kind === 'snacks') offer('snacks', 1);
  }
}
