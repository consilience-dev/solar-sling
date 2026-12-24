import '../../tokens.css';
import '../../base.css';
import '../race.css';
import './approach.css';
import { type Signal, signal } from '@preact/signals';
import { render } from 'preact';
import type { ApproachNow, ApproachPlan, ChartMark, Round, Spot, SystemChart } from './model';

export type * from './model';

const TUNING = {
  /** Units of the drawing in one shell radius. */
  unit: 100,
  /** Free room round the shell and the gate, shell radii. */
  room: 0.12,
  /** The drawing is at least so much wider than high. */
  aspect: 1.25,
  mark: { ring: 9, dot: 2.5, tick: 6 },
  other: 5,
};

interface Shows {
  isUp: Signal<boolean>;
  plan: Signal<ApproachPlan | null>;
  mark: Signal<string>;
  isLocked: Signal<boolean>;
  others: Signal<readonly string[]>;
}

export interface ApproachDisplay {
  /** The chart comes up. It stays until `show(false)`. */
  start(plan: ApproachPlan): void;
  /** Call it on every frame. It touches the page only where something has moved. */
  update(now: Readonly<ApproachNow>): void;
  show(isUp: boolean): void;
  dispose(): void;
}

const { unit } = TUNING;
/** On a drawing y runs down. */
const at = ({ x, y }: Spot) => ({ cx: x * unit, cy: -y * unit });
const placed = (mark: Readonly<ChartMark> | null): string =>
  mark ? `translate(${(mark.right * unit).toFixed(1)} ${(-mark.up * unit).toFixed(1)})` : '';

/** Holds the shell and the gate, and no more of the system than that. */
function boxOf({ gate }: SystemChart): string {
  const { room, aspect } = TUNING;
  const spots: Round[] = [{ x: 0, y: 0, radius: 1 }, ...(gate ? [gate] : [])];
  const from = (axis: 'x' | 'y') => Math.min(...spots.map((s) => s[axis] - s.radius)) - room;
  const to = (axis: 'x' | 'y') => Math.max(...spots.map((s) => s[axis] + s.radius)) + room;
  const high = to('y') - from('y');
  const wide = Math.max(to('x') - from('x'), high * aspect);
  const left = (to('x') + from('x') - wide) / 2;
  return [left, -to('y'), wide, high].map((v) => (v * unit).toFixed(1)).join(' ');
}

const Bodies = ({ chart }: { chart: SystemChart }) => (
  <>
    {chart.discs.map((disc, i) => (
      <ellipse
        key={i}
        class="chart-gas"
        rx={disc.long * unit}
        ry={disc.short * unit}
        transform={`translate(${disc.x * unit} ${-disc.y * unit}) rotate(${-disc.turned})`}
      />
    ))}
    {chart.roads.map(({ line, radius }, i) => (
      <polyline
        key={i}
        class="chart-road"
        points={line.map(({ x, y }) => `${x * unit},${-y * unit}`).join(' ')}
        stroke-width={2 * radius * unit}
      />
    ))}
    {chart.light > 0 && <circle class="chart-light" {...at(chart.star)} r={chart.light * unit} />}
    {chart.rocks.map((rock, i) => (
      <circle key={i} class="chart-rock" {...at(rock)} r={rock.radius * unit} />
    ))}
    <circle class="chart-star" {...at(chart.star)} r={chart.star.radius * unit} />
    {chart.gate && (
      <g class="chart-gate">
        <circle {...at(chart.gate)} r={chart.gate.radius * unit} />
        <text x={chart.gate.x * unit} y={-(chart.gate.y - chart.gate.radius) * unit + 16}>
          gate
        </text>
      </g>
    )}
  </>
);

const Chart = ({ shows, plan }: { shows: Shows; plan: ApproachPlan }) => {
  const { mark, other } = TUNING;
  const { ring, dot, tick } = mark;
  const isLocked = shows.isLocked.value;
  return (
    <section
      class={`approach-card race-plate ${isLocked ? 'is-locked' : ''}`}
      aria-label="Approach"
    >
      <h2>
        <b>Where do we arrive?</b>
        <span class="race-label">{plan.chart.name}</span>
      </h2>
      <svg viewBox={boxOf(plan.chart)} aria-hidden="true">
        <Bodies chart={plan.chart} />
        <circle class="chart-shell" r={unit} />
        {plan.others.map(({ name, color }, i) => {
          const place = shows.others.value[i];
          if (!place) return null;
          return (
            <g key={name} class="chart-other" transform={place} style={{ color }}>
              <circle r={other} />
              <text y={-other - 4}>{name}</text>
            </g>
          );
        })}
        <g class="chart-mark" transform={shows.mark.value}>
          <circle r={ring} />
          <circle class="is-dot" r={dot} />
          {[0, 90, 180, 270].map((turn) => (
            <path key={turn} d={`M0 ${-ring}v${-tick}`} transform={`rotate(${turn})`} />
          ))}
        </g>
      </svg>
      <p>
        {isLocked ? (
          <b>Locked.</b>
        ) : (
          <>
            {plan.keys.map((key) => (
              <kbd key={key}>{key}</kbd>
            ))}
            <span>move the mark</span>
          </>
        )}
      </p>
    </section>
  );
};

const Approach = ({ shows }: { shows: Shows }) => {
  const plan = shows.plan.value;
  return shows.isUp.value && plan ? <Chart shows={shows} plan={plan} /> : null;
};

/**
 * The chart of the system ahead, on which the pilot picks where the ship arrives. It holds no sums and tells no time for
 * a mark, because which way is quick is for the pilot to find out. Nothing here takes the pointer.
 */
export function createApproachDisplay(mount: HTMLElement): ApproachDisplay {
  const shows: Shows = {
    isUp: signal(false),
    plan: signal(null),
    mark: signal(''),
    isLocked: signal(false),
    others: signal([]),
  };
  const root = document.createElement('div');
  root.className = 'ui-root race approach';
  mount.append(root);
  render(<Approach shows={shows} />, root);

  return {
    start(plan) {
      shows.plan.value = plan;
      shows.others.value = [];
      shows.isLocked.value = false;
      shows.isUp.value = true;
    },
    update({ mark, isLocked, others }) {
      shows.mark.value = placed(mark);
      shows.isLocked.value = isLocked;
      const places = others.map(placed);
      if (places.join() !== shows.others.value.join()) shows.others.value = places;
    },
    show(isUp) {
      shows.isUp.value = isUp;
    },
    dispose() {
      render(null, root);
      root.remove();
    },
  };
}
