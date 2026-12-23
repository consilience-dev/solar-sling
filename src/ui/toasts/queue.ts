import type { GameEvent, ResourceKind, SlingQuality } from '@/contracts';
import type { FlightEvent } from '../cruise-moves';
import { formatDw, formatInt } from '../format';
import type { Toast, UiStore } from '../store';

const RESOURCE_NAME: Record<ResourceKind, string> = {
  fuel: 'Fuel',
  snacks: 'Snacks',
  scrap: 'Scrap',
  exotic: 'Exotic matter',
  boost: 'Boost charge',
  hull: 'Hull repair',
};
const SLING: Record<SlingQuality, { text: string; tone: Toast['tone'] }> = {
  perfect: { text: 'PERFECT', tone: 'good' },
  good: { text: 'Good sling', tone: 'good' },
  ok: { text: 'Sling', tone: 'neutral' },
  bad: { text: 'Bad release', tone: 'bad' },
};
/** What a pickup says when there is no room for it. */
const FULL: Partial<Record<ResourceKind, string>> = {
  fuel: 'Tank full',
  boost: 'Boosters full',
  hull: 'Hull is whole',
};
/** Less than this shows as nothing. */
const VISIBLE_AMOUNT = 0.05;
/** Keeps a sum of parts that should be whole, such as 2.9999999, from losing a piece. */
const ROUNDING = 1e-6;
const BRAKING = { text: 'Braking', tone: 'good' } as const;
const TOO_FAST = { text: 'Speeding up', tone: 'bad' } as const;
const DAMAGE: Record<Extract<GameEvent, { type: 'damage' }>['cause'], string> = {
  planet: 'Hit a planet',
  star: 'Burned by a star',
  asteroid: 'Hit an asteroid',
  beam: 'Caught in a beam',
  flare: 'Caught in a flare',
  heat: 'Overheated',
  shell: 'Hit by a shock wave',
  dust: 'Worn down by dust',
  rogue: 'Hit a rogue world',
  debris: 'Hit debris',
};

let nextId = 1;
/** What a pickup toast counts, so later pickups can be added to it. */
const pickups = new WeakMap<Toast, { kind: ResourceKind; amount: number }>();
export const pickupKind = (toast: Toast): ResourceKind | undefined => pickups.get(toast)?.kind;

/**
 * Queues a message. A warning that is already waiting or showing is not repeated, but takes on the
 * latest detail.
 */
export function pushToast(store: UiStore, toast: Omit<Toast, 'id'>): void {
  const queue = store.toasts.peek();
  const same =
    toast.kind === 'warning' && queue.find((t) => t.kind === 'warning' && t.text === toast.text);
  if (same) {
    if (same.detail !== toast.detail) {
      store.toasts.value = queue.map((t) => (t === same ? { ...toast, id: same.id } : t));
    }
    return;
  }
  store.toasts.value = [...queue, { ...toast, id: nextId++ }];
}

/** Adds to the message already showing for this resource, or starts one. */
export function pushPickup(store: UiStore, kind: ResourceKind, amount: number): void {
  const queue = store.toasts.peek();
  const existing = queue.find((t) => pickups.get(t)?.kind === kind);
  const total = amount + (existing ? (pickups.get(existing)?.amount ?? 0) : 0);
  if (total < VISIBLE_AMOUNT) {
    const text = FULL[kind];
    const isShown = queue.some((t) => t.text === text);
    if (text && !isShown) pushToast(store, { kind: 'info', text, tone: 'neutral' });
    return;
  }
  // The cargo box and the shop count whole pieces, rounded down.
  const whole = Math.floor(total + ROUNDING);
  const toast: Toast = {
    id: existing?.id ?? nextId++,
    kind: 'pickup',
    text: RESOURCE_NAME[kind],
    detail: whole > 0 ? `+${formatInt(whole)}` : undefined,
    tone: 'good',
  };
  pickups.set(toast, { kind, amount: total });
  store.toasts.value = existing
    ? queue.map((t) => (t === existing ? toast : t))
    : [...queue, toast];
}

/** The messages to draw: warnings always get a place, the rest fill what is left, oldest first. */
export function visibleToasts(queue: readonly Toast[], limit: number): Toast[] {
  const chosen = new Set(queue.filter((t) => t.kind === 'warning').slice(0, limit));
  for (const t of queue) if (chosen.size < limit) chosen.add(t);
  return queue.filter((t) => chosen.has(t));
}

export function dismissToast(store: UiStore, id: number): void {
  store.toasts.value = store.toasts.peek().filter((t) => t.id !== id);
}

const warn = (text: string, detail?: string): Omit<Toast, 'id'> => ({
  kind: 'warning',
  text,
  detail,
  tone: 'bad',
});

function describe(e: FlightEvent, isFinale: boolean): Omit<Toast, 'id'> | null {
  switch (e.type) {
    case 'tetherRelease':
      // At the diner the crew wants to slow down.
      if (isFinale)
        return { kind: 'sling', ...(e.dw < 0 ? BRAKING : TOO_FAST), detail: formatDw(e.dw) };
      return { kind: 'sling', ...SLING[e.quality], detail: formatDw(e.dw) };
    case 'flyby':
      return { kind: 'sling', text: 'Close flyby', tone: 'good', detail: formatDw(e.dw) };
    case 'ringPass':
      return e.clean ? { kind: 'sling', text: 'Clean ring', tone: 'good' } : null;
    case 'demolish':
      return { kind: 'sling', text: 'Smashed it', tone: 'good' };
    case 'damage':
      return warn(DAMAGE[e.cause], `Hull ${e.hull}`);
    case 'bumper':
      return { kind: 'info', text: 'Bumper saved you', tone: 'good' };
    case 'tetherOverheat':
      return warn('Tether overheated');
    case 'flareWarn':
      return warn('Flare building');
    case 'heatWarning':
      return warn('Too hot');
    case 'fuelEmpty':
      return warn('Out of fuel');
    case 'snacksLow':
      return warn('Snacks running low', `${e.rations.toFixed(1)} left`);
    default:
      return null;
  }
}

/** Turns the sim's events for this frame into messages. Continuous scooping is left to the bars. */
export function pushEvents(store: UiStore, events: readonly FlightEvent[]): void {
  for (const e of events) {
    if (e.type === 'pickup') pushPickup(store, e.kind, e.amount);
    else {
      const toast = describe(e, store.mode.peek() === 'finale');
      if (toast) pushToast(store, toast);
    }
  }
}
