import '../../tokens.css';
import '../../base.css';
import '../race.css';
import './approach.css';
import { type Signal, signal } from '@preact/signals';
import { render } from 'preact';
import type { ApproachNow, ApproachPlan, ChartMark, Round, Spot, SystemChart } from './model';

export type * from './model';

const TUNING = {
  /** Units of the drawing in one shell radius, and its width in them. It is smaller where a system of more stars would be cut off. They and the ring stay so far inside the edge. */
  unit: 98,
  width: 340,
  inEdge: 8,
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
  /** With the computer's own mark so near to the gate, units, one of their names goes above and the other below. */
  crowded: 60,
  /** The computer's own mark shows once the pilot's is so far from it, shell radii. */
  moved: 0.04,
};

/** What of the system is drawn: how large, and which spot of it is in the middle. */
interface Frame extends Spot {
  zoom: number;
}

interface Shows {
  isUp: Signal<boolean>;
  plan: Signal<ApproachPlan | null>;
  mark: Signal<string>;
  isLocked: Signal<boolean>;
  others: Signal<readonly string[]>;
  hasMoved: Signal<boolean>;
  way: Signal<string>;
  frame: Signal<Frame>;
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
const inFrame = <T extends Spot>(spot: T, { zoom, x, y }: Frame): T => ({
  ...spot,
  x: (spot.x - x) * zoom,
  y: (spot.y - y) * zoom,
});
const markIn = ({ right, up }: Readonly<ChartMark>, frame: Frame) =>
  at(inFrame({ x: right, y: up }, frame));
const placed = (mark: Readonly<ChartMark> | null, frame: Frame): string => {
  if (!mark) return '';
  const { cx, cy } = markIn(mark, frame);
  return `translate(${cx.toFixed(1)} ${cy.toFixed(1)})`;
};
const STAR = { x: 0, y: 0 };

/**
 * The way from a mark past the near face of the star to a gate beside it. It runs straight across from the far side and
 * doubles back from the gate's own, which shows the turn.
 */
function wayTo({ gate, sides }: SystemChart, mark: Readonly<ChartMark>, frame: Frame): string {
  if (!gate || sides.length === 0) return '';
  const { x, y } = gatePlace(inFrame(gate, frame));
  const from = markIn(mark, frame);
  const star = at(inFrame(STAR, frame));
  const words = [from.cx, from.cy, star.cx, star.cy, star.cx, star.cy, x, y].map((v) =>
    v.toFixed(1),
  );
  return `M${words.slice(0, 2).join(' ')}C${words.slice(2).join(' ')}`;
}

/** Every star and the ring are on the drawing whole, in the middle of it and as large as that allows. */
function frameOf({ stars }: SystemChart): Frame {
  const { inEdge, leastZoom } = TUNING;
  const all: Round[] = [{ ...STAR, radius: 1 }, ...stars];
  const span = (of: (r: Round) => number, size: number) => {
    const from = Math.min(...all.map((r) => of(r) - r.radius));
    const to = Math.max(...all.map((r) => of(r) + r.radius));
    return { middle: (from + to) / 2, fits: (size - 2 * inEdge) / ((to - from) * unit) };
  };
  const across = span(({ x }) => x, width);
  const rise = span(({ y }) => y, high);
  return {
    ...{ x: across.middle, y: rise.middle },
    zoom: Math.max(leastZoom, Math.min(1, across.fits, rise.fits)),
  };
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

function framed(chart: SystemChart, frame: Frame): SystemChart {
  const by = frame.zoom;
  const spot = <T extends Spot>(s: T): T => inFrame(s, frame);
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

const Gate = ({ gate, isNamedAbove }: { gate: Round; isNamedAbove: boolean }) => {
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
      <text y={isNamedAbove ? -gate.radius * unit - 7 : isOut ? 26 : gate.radius * unit + 16}>
        gate
      </text>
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

const Sides = ({ chart: { sides, gate }, frame }: { chart: SystemChart; frame: Frame }) => {
  const { side, clearOfGate } = TUNING;
  const { out, line, middle, beside } = side;
  const taken = gate && gatePlace(gate);
  const star = at(inFrame(STAR, frame));
  return (
    <>
      {sides.map(({ x, y, text }, i) => {
        const far = unit * frame.zoom + out;
        const [cx, cy] = [star.cx + x * far, star.cy - y * far];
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

const Bodies = ({ chart, isCrowded }: { chart: SystemChart; isCrowded: boolean }) => (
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
    {chart.gate && <Gate gate={chart.gate} isNamedAbove={isCrowded} />}
  </>
);

const Chart = ({ shows, plan }: { shows: Shows; plan: ApproachPlan }) => {
  const { mark, other } = TUNING;
  const { ring, dot, tick } = mark;
  const isLocked = shows.isLocked.value;
  const frame = shows.frame.value;
  const chart = framed(plan.chart, frame);
  const own = markIn(plan.own, frame);
  const gate = chart.gate && gatePlace(chart.gate);
  const isCrowded = gate !== null && Math.hypot(own.cx - gate.x, own.cy - gate.y) < TUNING.crowded;
  return (
    <section
      class={`approach-card race-plate ${isLocked ? 'is-locked' : ''}`}
      aria-label="Approach"
    >
      <h2>
        <b>{plan.canPick ? 'Where do we arrive?' : 'What is ahead'}</b>
        <span class="race-label">{plan.chart.name}</span>
      </h2>
      <svg viewBox={BOX} aria-hidden="true">
        <Bodies chart={chart} isCrowded={isCrowded} />
        {plan.canPick && (
          <circle class="chart-shell" {...at(inFrame(STAR, frame))} r={unit * frame.zoom} />
        )}
        <path class="chart-way" d={shows.way.value} />
        <Sides chart={chart} frame={frame} />
        {shows.hasMoved.value && (
          <g class="chart-own" transform={placed(plan.own, frame)}>
            <circle r={ring} />
            <text y={isCrowded ? ring + 16 : -ring - 5}>
              {isLocked ? 'computer' : `computer (${plan.back})`}
            </text>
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
      {/* Before the race nothing can be picked yet, and no key is named. */}
      {(!plan.canPick || plan.keys.length > 0) && (
        <p>
          {!plan.canPick ? (
            <b>The computer sets us down.</b>
          ) : isLocked ? (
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
      )}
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
    frame: signal({ x: 0, y: 0, zoom: 1 }),
  };
  const root = document.createElement('div');
  root.className = 'ui-root race approach';
  mount.append(root);
  render(<Approach shows={shows} />, root);

  return {
    start(plan) {
      shows.plan.value = plan;
      shows.frame.value = frameOf(plan.chart);
      shows.others.value = [];
      shows.isLocked.value = false;
      shows.isUp.value = true;
    },
    update({ mark, isLocked, others }) {
      shows.mark.value = placed(mark, shows.frame.value);
      shows.isLocked.value = isLocked;
      const plan = shows.plan.value;
      if (plan) shows.way.value = wayTo(plan.chart, mark, shows.frame.value);
      const own = plan?.own ?? mark;
      shows.hasMoved.value = Math.hypot(mark.right - own.right, mark.up - own.up) > TUNING.moved;
      const places = others.map((other) => placed(other, shows.frame.value));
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
