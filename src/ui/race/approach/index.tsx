import '../../tokens.css';
import '../../base.css';
import '../race.css';
import './approach.css';
import { type Signal, signal } from '@preact/signals';
import { render } from 'preact';
import type { ApproachNow, ApproachPlan, ChartMark, Round, Spot, SystemChart } from './model';

export type * from './model';

const TUNING = {
  /** Units of the drawing in one shell radius, and its width in them. The star is in the middle. */
  unit: 98,
  width: 340,
  /** A gate beyond the edge is shown by an arrow so far inside it. */
  inside: 26,
  /** The drawing is so much wider than high. */
  aspect: 1.2,
  mark: { ring: 9, dot: 2.5, tick: 6 },
  other: 5,
  /** The words for a side stand so far out, shell radii. Beside the star they take a line each for the first and the rest. */
  side: { out: 1.28, line: 14, middle: 5, beside: 0.7 },
  /** So near to the word for the gate, units, they go below it, and so near to the edge, clear of a mark. */
  clearOfGate: { x: 60, y: 44, edge: 34 },
  /** The computer's own mark shows once the pilot's is so far from it, shell radii. */
  moved: 0.04,
};

interface Shows {
  isUp: Signal<boolean>;
  plan: Signal<ApproachPlan | null>;
  mark: Signal<string>;
  isLocked: Signal<boolean>;
  others: Signal<readonly string[]>;
  hasMoved: Signal<boolean>;
}

export interface ApproachDisplay {
  /** The chart comes up. It stays until `show(false)`. */
  start(plan: ApproachPlan): void;
  /** Call it on every frame. It touches the page only where something has moved. */
  update(now: Readonly<ApproachNow>): void;
  show(isUp: boolean): void;
  dispose(): void;
}

const { unit, width } = TUNING;
const high = width / TUNING.aspect;
const BOX = [-width / 2, -high / 2, width, high].join(' ');
/** On a drawing y runs down. */
const at = ({ x, y }: Spot) => ({ cx: x * unit, cy: -y * unit });
const placed = (mark: Readonly<ChartMark> | null): string =>
  mark ? `translate(${(mark.right * unit).toFixed(1)} ${(-mark.up * unit).toFixed(1)})` : '';

/** Where the gate is drawn: at its place, or at the edge on the way to it. */
function gatePlace(gate: Round) {
  const { inside } = TUNING;
  const { cx, cy } = at(gate);
  const over = Math.max(Math.abs(cx) / (width / 2 - inside), Math.abs(cy) / (high / 2 - inside));
  const isOut = over > 1;
  return { cx, cy, isOut, x: isOut ? cx / over : cx, y: isOut ? cy / over : cy };
}

const Gate = ({ gate }: { gate: Round }) => {
  const { cx, cy, isOut, x, y } = gatePlace(gate);
  return (
    <g class="chart-gate" transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
      {isOut ? (
        <path
          d="M20 0L-8 -7L-3 0L-8 7Z"
          transform={`rotate(${((Math.atan2(cy, cx) * 180) / Math.PI).toFixed(1)})`}
        />
      ) : (
        <circle r={gate.radius * unit} />
      )}
      <text y={isOut ? 26 : gate.radius * unit + 16}>gate</text>
    </g>
  );
};

const Flows = ({ flows }: Pick<SystemChart, 'flows'>) => (
  <>
    {flows.map(({ turn, isFar, ...spot }, i) => {
      const { cx, cy } = at(spot);
      return (
        <path
          key={i}
          class={`chart-flow ${isFar ? 'is-far' : ''}`}
          d="M-9 -6L-2 0L-9 6M1 -6L8 0L1 6"
          transform={`translate(${cx.toFixed(1)} ${cy.toFixed(1)}) rotate(${(-turn).toFixed(1)})`}
        />
      );
    })}
  </>
);

const Sides = ({ chart: { sides, gate } }: { chart: SystemChart }) => {
  const { side, clearOfGate } = TUNING;
  const { out, line, middle, beside } = side;
  const taken = gate && gatePlace(gate);
  return (
    <>
      {sides.map(({ x, y, text }, i) => {
        const { cx, cy } = at({ x: x * out, y: y * out });
        const isNear =
          taken && Math.abs(cx - taken.x) < clearOfGate.x && Math.abs(cy - taken.y) < clearOfGate.y;
        const [x1, y1] = isNear
          ? [Math.sign(cx) * (width / 2 - clearOfGate.edge), taken.y + clearOfGate.y]
          : [cx, cy];
        const [first, ...rest] = text.split(' ');
        const lines = Math.abs(x) > beside ? [first, rest.join(' ')] : [text];
        return (
          <text
            key={i}
            class="chart-side"
            transform={`translate(${x1.toFixed(1)} ${y1.toFixed(1)})`}
          >
            {lines.map((words, j) => (
              <tspan key={words} x={0} y={middle + j * line}>
                {words}
              </tspan>
            ))}
          </text>
        );
      })}
    </>
  );
};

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
    <Flows flows={chart.flows.filter((f) => f.isFar)} />
    {chart.stars.map((star, i) => (
      <circle key={i} class="chart-light" {...at(star)} r={star.light * unit} />
    ))}
    {chart.rocks.map((rock, i) => (
      <circle key={i} class="chart-rock" {...at(rock)} r={rock.radius * unit} />
    ))}
    {chart.stars.map((star, i) => (
      <circle key={i} class="chart-star" {...at(star)} r={star.radius * unit} />
    ))}
    <Flows flows={chart.flows.filter((f) => !f.isFar)} />
    {chart.gate && <Gate gate={chart.gate} />}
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
      <svg viewBox={BOX} aria-hidden="true">
        <Bodies chart={plan.chart} />
        <circle class="chart-shell" r={unit} />
        <Sides chart={plan.chart} />
        {shows.hasMoved.value && (
          <g class="chart-own" transform={placed(plan.own)}>
            <circle r={ring} />
            <text y={-ring - 5}>{isLocked ? 'computer' : `computer (${plan.back})`}</text>
          </g>
        )}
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
            <span>pick the side</span>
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
    hasMoved: signal(false),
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
      const own = shows.plan.value?.own ?? mark;
      shows.hasMoved.value = Math.hypot(mark.right - own.right, mark.up - own.up) > TUNING.moved;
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
