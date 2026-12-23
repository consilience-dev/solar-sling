import './ship-gauges.css';
import { useComputed } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { ResourceKind } from '@/contracts';
import { useStore } from '../context';
import { formatInt, fraction } from '../format';
import type { Toast } from '../store';
import { dismissToast, pickupKind } from '../toasts/queue';
import { useShown } from '../tutorial/shown';
import { useHud } from './use-hud';

const TUNING = {
  /** Distance of the arcs from the middle of the ship, as a share of the screen height, over the ship's own size. */
  air: 0.045,
  /** At least this far out, CSS pixels. */
  minRadius: 40,
  /** Half the angle of an arc, degrees. */
  halfAngle: 44,
  /** Angle between two boosts, degrees. */
  gap: 7,
  lowFuel: 0.2,
  /** How long a gain stays, and how long one that keeps growing may stay, ms. */
  gainMs: 1400,
  gainMaxMs: 5000,
  mostGains: 3,
};

/** What a gain is called at the ship. Short, because the hands are busy. */
const GAIN: Record<ResourceKind, string> = {
  fuel: 'fuel',
  boost: 'boost',
  scrap: 'scrap',
  snacks: 'snacks',
  exotic: 'exotic',
  hull: 'hull',
};

/** An arc around the middle. Angles in degrees, clockwise from the right, as on the screen. */
export function arcPath(radius: number, from: number, to: number): string {
  const at = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    return `${(radius * Math.cos(a)).toFixed(1)} ${(radius * Math.sin(a)).toFixed(1)}`;
  };
  const isLong = Math.abs(to - from) > 180;
  return `M${at(from)}A${radius} ${radius} 0 ${isLong ? 1 : 0} ${to > from ? 1 : 0} ${at(to)}`;
}

/** Counts up whenever the value grows, so that an element with it as its key plays its pulse again. */
function useFed(value: number): number {
  const last = useRef(value);
  const count = useRef(0);
  if (value > last.current) count.current++;
  last.current = value;
  return count.current;
}

function FuelArc({ radius }: { radius: number }) {
  // Whole percent are enough: the arc is not redrawn for less.
  const left = useHud((h) => Math.round(100 * fraction(h.fuel, h.maxFuel)) / 100).value;
  const fuel = useHud((h) => formatInt(h.fuel));
  const isLow = left <= TUNING.lowFuel;
  const fed = useFed(left);
  const { halfAngle } = TUNING;
  // It drains from the top, like a tank.
  const bottom = 180 - halfAngle;
  const full = arcPath(radius, bottom, bottom + 2 * halfAngle);
  return (
    <>
      <svg aria-hidden="true">
        <g
          key={fed}
          class={`ship-gauge ${isLow ? 'is-low' : ''} ${fed > 0 ? 'is-fed' : ''}`}
          data-point="fuel"
        >
          <path class="ship-arc ship-arc--under" d={full} />
          <path class="ship-arc ship-arc--empty" d={full} />
          {left > 0 && (
            <path class="ship-arc" d={arcPath(radius, bottom, bottom + 2 * halfAngle * left)} />
          )}
        </g>
      </svg>
      <span class="ship-fuel-value ui-num" style={{ left: `${-radius - 10}px` }}>
        {fuel}
        <span class="ui-sr"> fuel</span>
      </span>
    </>
  );
}

function BoostArc({ radius }: { radius: number }) {
  const count = useHud((h) => Math.floor(h.boost)).value;
  const max = useHud((h) => h.maxBoost).value;
  const fed = useFed(count);
  if (max < 1) return null;
  const { halfAngle, gap } = TUNING;
  const step = (2 * halfAngle + gap) / max;
  // The first one is at the bottom.
  const piece = (i: number) =>
    arcPath(radius, halfAngle - i * step - (step - gap), halfAngle - i * step);
  return (
    <svg role="img" aria-label={`${count} of ${max} boosts`}>
      <g
        key={fed}
        class={`ship-gauge ship-gauge--boost ${fed > 0 ? 'is-fed' : ''}`}
        data-point="boost"
      >
        {Array.from({ length: max }, (_, i) => (
          <g key={i}>
            <path class="ship-arc ship-arc--under" d={piece(i)} />
            <path class={`ship-arc ${i < count ? '' : 'ship-arc--empty'}`} d={piece(i)} />
          </g>
        ))}
      </g>
    </svg>
  );
}

function Gain({ toast }: { toast: Toast }) {
  const store = useStore();
  const paused = store.paused.value;
  const [born] = useState(() => performance.now());
  // A gain that grows is a new object with the same id, which restarts its time.
  useEffect(() => {
    if (paused) return;
    const left = Math.min(TUNING.gainMs, TUNING.gainMaxMs - (performance.now() - born));
    const timer = setTimeout(() => dismissToast(store, toast.id), Math.max(0, left));
    return () => clearTimeout(timer);
  }, [toast, paused, store, born]);
  const kind = pickupKind(toast);
  if (!kind || !toast.detail) return null;
  return (
    <li class="ship-gain ui-num" style={{ '--c': `var(--c-${kind})` }}>
      {toast.detail} {GAIN[kind]}
    </li>
  );
}

/** What the hands use, where the eyes are. Follows the ship and is drawn only while the app says where that is. */
export function ShipGauges() {
  const { tutorial, toasts } = useStore();
  const ship = tutorial?.ship;
  const isThere = useComputed(() => ship?.value != null).value;
  const radius = useComputed(() => {
    const r = (ship?.value?.r ?? 0) + TUNING.air;
    return Math.max(TUNING.minRadius, Math.round(r * window.innerHeight));
  }).value;
  const place = useComputed(() => {
    const at = ship?.value;
    return at
      ? `transform: translate(${(at.x * window.innerWidth).toFixed(1)}px, ${(at.y * window.innerHeight).toFixed(1)}px)`
      : '';
  });
  const hasFuel = useShown('fuel');
  const hasBoost = useShown('boost');
  const isLow = useHud((h) => fraction(h.fuel, h.maxFuel) <= TUNING.lowFuel).value;
  if (!isThere) return null;
  const gains = toasts.value.filter((t) => t.kind === 'pickup').slice(-TUNING.mostGains);
  return (
    <div class="ship-gauges" style={place}>
      {(hasFuel || isLow) && <FuelArc radius={radius} />}
      {hasBoost && <BoostArc radius={radius} />}
      <ul class="ship-gains" style={{ left: `${radius * 0.8}px`, top: `${-radius * 0.8}px` }}>
        {gains.map((toast) => (
          <Gain key={toast.id} toast={toast} />
        ))}
      </ul>
    </div>
  );
}
