import '../../tokens.css';
import '../../base.css';
import '../race.css';
import './approach.css';
import { type Signal, signal } from '@preact/signals';
import { render } from 'preact';
import type { ApproachNow, ApproachPlan, ChartMark, Round, Spot, SystemChart } from './model';

export type * from './model';

const TUNING = {
  /** Units of the drawing in one shell radius, and its width in them. The ring is in the middle. It is smaller where another star would be cut off, which stays so far inside the edge. */
  unit: 98,
  width: 340,
  starInside: 8,
  leastZoom: 0.45,
  /** Arrows are at least so far apart, units. */
  arrows: 23,
  /** A gate beyond the edge is shown by an arrow so far inside it. */
  inside: 26,
  /** The drawing is so much wider than high. */
  aspect: 1.2,
  mark: { ring: 9, dot: 2.5, tick: 6 },
  other: 5,
  /** The words for a side stand so far beyond the ring, units. Beside the star they take a line each for the first and the rest. */
  side: { out: 27, line: 14, middle: 5, beside: 0.7 },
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
  way: Signal<string>;
  zoom: Signal<number>;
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
const placed = (mark: Readonly<ChartMark> | null, zoom: number): string =>
  mark
    ? `translate(${(mark.right * unit * zoom).toFixed(1)} ${(-mark.up * unit * zoom).toFixed(1)})`
    : '';

/**
 * The way from a mark past the near face of the star to a gate beside it. It runs straight across from the far side and
 * doubles back from the gate's own, which shows the turn.
 */
function wayTo({ gate, sides }: SystemChart, mark: Readonly<ChartMark>, zoom: number): string {
  if (!gate || sides.length === 0) return '';
  const { x, y } = gatePlace({ ...gate, x: gate.x * zoom, y: gate.y * zoom });
  const by = unit * zoom;
  const from = `${(mark.right * by).toFixed(1)} ${(-mark.up * by).toFixed(1)}`;
  return `M${from}C0 0 0 0 ${x.toFixed(1)} ${y.toFixed(1)}`;
}

/** How much smaller than usual a chart is drawn, so that every star is on it whole. */
function zoomOf({ stars }: SystemChart): number {
  const { starInside, leastZoom } = TUNING;
  const fits = stars.map(({ x, y, radius }) =>
    Math.min(
      (width / 2 - starInside) / ((Math.abs(x) + radius) * unit),
      (high / 2 - starInside) / ((Math.abs(y) + radius) * unit),
    ),
  );
  return Math.max(leastZoom, Math.min(1, ...fits));
}

/** Leaves out arrows that would lie on one another. */
function apart(flows: SystemChart['flows']): SystemChart['flows'] {
  const kept: SystemChart['flows'][number][] = [];
  for (const flow of flows) {
    const isNear = kept.some(
      ({ x, y }) => Math.hypot(x - flow.x, y - flow.y) * unit < TUNING.arrows,
    );
    if (!isNear) kept.push(flow);
  }
  return kept;
}

function zoomed(chart: SystemChart, by: number): SystemChart {
  const spot = <T extends Spot>(s: T): T => ({ ...s, x: s.x * by, y: s.y * by });
  const round = <T extends Round>(s: T): T => ({ ...spot(s), radius: s.radius * by });
  return {
    ...chart,
    stars: chart.stars.map((s) => ({ ...round(s), light: s.light * by })),
    gate: chart.gate && round(chart.gate),
    rocks: chart.rocks.map(round),
    roads: chart.roads.map(({ line, radius }) => ({ line: line.map(spot), radius: radius * by })),
    flows: apart(chart.flows.map(spot)),
  };
}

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
    {flows.map(({ turn, ...spot }, i) => {
      const { cx, cy } = at(spot);
      return (
        <path
          key={i}
          class="chart-flow"
          d="M-9 -6L-2 0L-9 6M1 -6L8 0L1 6"
          transform={`translate(${cx.toFixed(1)} ${cy.toFixed(1)}) rotate(${(-turn).toFixed(1)})`}
        />
      );
    })}
  </>
);

const Sides = ({ chart: { sides, gate }, zoom }: { chart: SystemChart; zoom: number }) => {
  const { side, clearOfGate } = TUNING;
  const { out, line, middle, beside } = side;
  const taken = gate && gatePlace(gate);
  return (
    <>
      {sides.map(({ x, y, text }, i) => {
        const far = unit * zoom + out;
        const [cx, cy] = [x * far, -y * far];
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
    {chart.roads.map(({ line, radius }, i) => (
      <polyline
        key={i}
        class="chart-road"
        points={line.map(({ x, y }) => `${x * unit},${-y * unit}`).join(' ')}
        stroke-width={2 * radius * unit}
      />
    ))}
    <Flows flows={chart.flows} />
    {chart.stars.map((star, i) => (
      <circle key={i} class="chart-light" {...at(star)} r={star.light * unit} />
    ))}
    {chart.rocks.map((rock, i) => (
      <circle key={i} class="chart-rock" {...at(rock)} r={rock.radius * unit} />
    ))}
    {chart.stars.map((star, i) => (
      <circle key={i} class="chart-star" {...at(star)} r={star.radius * unit} />
    ))}
    {chart.gate && <Gate gate={chart.gate} />}
  </>
);

const Chart = ({ shows, plan }: { shows: Shows; plan: ApproachPlan }) => {
  const { mark, other } = TUNING;
  const { ring, dot, tick } = mark;
  const isLocked = shows.isLocked.value;
  const zoom = shows.zoom.value;
  const chart = zoomed(plan.chart, zoom);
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
        <Bodies chart={chart} />
        <circle class="chart-shell" r={unit * zoom} />
        <path class="chart-way" d={shows.way.value} />
        <Sides chart={chart} zoom={zoom} />
        {shows.hasMoved.value && (
          <g class="chart-own" transform={placed(plan.own, zoom)}>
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
    way: signal(''),
    zoom: signal(1),
  };
  const root = document.createElement('div');
  root.className = 'ui-root race approach';
  mount.append(root);
  render(<Approach shows={shows} />, root);

  return {
    start(plan) {
      shows.plan.value = plan;
      shows.zoom.value = zoomOf(plan.chart);
      shows.others.value = [];
      shows.isLocked.value = false;
      shows.isUp.value = true;
    },
    update({ mark, isLocked, others }) {
      shows.mark.value = placed(mark, shows.zoom.value);
      shows.isLocked.value = isLocked;
      const plan = shows.plan.value;
      if (plan) shows.way.value = wayTo(plan.chart, mark, shows.zoom.value);
      const own = plan?.own ?? mark;
      shows.hasMoved.value = Math.hypot(mark.right - own.right, mark.up - own.up) > TUNING.moved;
      const places = others.map((other) => placed(other, shows.zoom.value));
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
