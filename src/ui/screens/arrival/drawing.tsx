import { CHART, type Chart, type LaneLine, type Placed, STAMP } from './chart';

const TUNING = {
  /** Rays round a star: how many, and where they start and end as a share of its radius. */
  rays: 12,
  rayFrom: 1.28,
  rayTo: [1.62, 1.44],
  /** The lit side: a smaller disc, moved up and to the left. */
  litSize: 0.7,
  litShift: 0.2,
  /** Tilt of drawn planet rings, in degrees, and how flat they look. */
  ringTilt: -18,
  ringFlat: 0.32,
  /** The disc round a black hole: how far its three tones and its inner edge reach, as shares of the radius. */
  disc: [2.1, 1.8, 1.45, 1.12],
  discFlat: 0.3,
  halo: 1.18,
  /** Worlds smaller than this are plain dots. */
  dotBelow: 3,
};

function Rays({ x, y, r }: Placed) {
  const path = Array.from({ length: TUNING.rays }, (_, i) => {
    const angle = (2 * Math.PI * i) / TUNING.rays;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const [from, to] = [r * TUNING.rayFrom, r * TUNING.rayTo[i % 2]!];
    return `M${x + from * cos} ${y + from * sin}L${x + to * cos} ${y + to * sin}`;
  });
  return <path class="chart-ink" d={path.join('')} />;
}

/** The near half or the far half of a planet's ring. */
function RingHalf({ x, y, r, tint, isNear }: Placed & { tint: string; isNear: boolean }) {
  const [rx, ry] = [r * 1.75, r * 1.75 * TUNING.ringFlat];
  const d = `M${-rx} 0A${rx} ${ry} 0 0 ${isNear ? 0 : 1} ${rx} 0`;
  return (
    <g transform={`translate(${x} ${y}) rotate(${TUNING.ringTilt})`}>
      <path class="chart-ring-ink" d={d} />
      <path class="chart-ring" d={d} style={{ stroke: tint }} />
    </g>
  );
}

/** The far or the near half of the hot disc round a black hole: an inked band in three tones, brightest inside. */
function DiscHalf({ r, isNear }: { r: number; isNear: boolean }) {
  const half = (reach: number, sweep: number) => {
    const rx = r * reach;
    return `A${rx} ${rx * TUNING.discFlat} 0 0 ${sweep} ${sweep === (isNear ? 0 : 1) ? rx : -rx} 0`;
  };
  const there = isNear ? 0 : 1;
  const inner = TUNING.disc.at(-1)!;
  const band = (outer: number) =>
    `M${-r * outer} 0${half(outer, there)}L${r * inner} 0${half(inner, 1 - there)}Z`;
  const [edge, middle, hot] = TUNING.disc;
  return (
    <>
      <path class="chart-disc-edge" d={band(edge!)} />
      <path class="chart-disc-middle" d={band(middle!)} />
      <path class="chart-disc-hot" d={band(hot!)} />
      {/* Ink along the rims only: the two halves meet without a line. */}
      <path class="chart-disc-ink" d={`M${-r * edge!} 0${half(edge!, there)}`} />
    </>
  );
}

function World(placed: Placed) {
  const { body, x, y, r, paint } = placed;
  if (r < TUNING.dotBelow) return <circle class="chart-dot" cx={x} cy={y} r={r} fill={paint[0]} />;
  if (body.kind === 'blackHole')
    return (
      <g transform={`translate(${x} ${y}) rotate(${TUNING.ringTilt})`}>
        <DiscHalf r={r} isNear={false} />
        {/* Light from behind the hole, bent over the top of it. */}
        <circle class="chart-halo" r={r * TUNING.halo} />
        <circle class="chart-hole" r={r} />
        <DiscHalf r={r} isNear />
      </g>
    );
  if (body.kind === 'station')
    return (
      <path
        class="chart-body"
        fill={paint[0]}
        d={`M${x} ${y - r * 1.4}L${x + r * 1.4} ${y}L${x} ${y + r * 1.4}L${x - r * 1.4} ${y}Z`}
      />
    );
  const rings = body.visual.type === 'planet' ? body.visual.rings : null;
  const shift = r * TUNING.litShift;
  return (
    <>
      {body.kind === 'star' && <Rays {...placed} />}
      {rings && <RingHalf {...placed} tint={rings.tint} isNear={false} />}
      <circle cx={x} cy={y} r={r} fill={paint[0]} />
      <circle cx={x - shift} cy={y - shift} r={r * TUNING.litSize} fill={paint[1]} />
      <circle class="chart-body" cx={x} cy={y} r={r} fill="none" />
      {rings && <RingHalf {...placed} tint={rings.tint} isNear />}
    </>
  );
}

/** A way in. The lit one is painted, and the saucer waits at its foot. */
function Lane({ lane, isLit }: { lane: LaneLine; isLit: boolean }) {
  const { x, y0, y1 } = lane;
  const size = isLit ? 9 : 5.5;
  const head = `M${x} ${y1 - size}L${x + size * 0.8} ${y1 + size * 0.7}H${x - size * 0.8}Z`;
  return (
    <g
      class={`chart-lane ${isLit ? 'is-lit' : ''} ${lane.isRisky || lane.isSwept ? 'is-risky' : ''}`}
    >
      {isLit && <path class="chart-lane-ink" d={`M${x} ${y0}V${y1}`} />}
      <path class="chart-lane-line" d={`M${x} ${y0}V${y1}`} />
      <path class="chart-lane-head" d={head} />
      {isLit && (
        <g transform={`translate(${x} ${y0 + 3}) scale(1.35)`}>
          <path class="chart-dome" d="M-6 -3a6 7 0 0 1 12 0z" />
          <ellipse class="chart-hull" cx="0" cy="0" rx="13" ry="5" />
          <path class="chart-shine" d="M-9 -1.500a10 3 0 0 1 8 -1.700" />
        </g>
      )}
    </g>
  );
}

/** The system from above: flat paint, three tones, one even ink line. */
export function Drawing({ chart, lit }: { chart: Chart; lit: number }) {
  const { half, top, height, rim } = CHART;
  return (
    <svg
      class="chart-drawing"
      viewBox={`${-half} ${top} ${2 * half} ${height}`}
      aria-hidden="true"
      focusable="false"
    >
      <circle class="chart-rim" cx="0" cy="0" r={rim} />
      {chart.orbits.map((o) => (
        <ellipse
          key={`${o.cx} ${o.cy} ${o.rx} ${o.turn}`}
          class="chart-orbit"
          cx={o.cx}
          cy={o.cy}
          rx={o.rx}
          ry={o.ry}
          transform={`rotate(${o.turn} ${o.cx} ${o.cy})`}
        />
      ))}
      {chart.exits.map(({ x, y, dx, dy }) => (
        <path
          key={`${x} ${y}`}
          class="chart-exit"
          d="M-6 5L0 -3L6 5"
          transform={`translate(${x + 10 * dx} ${y + 10 * dy}) rotate(${(Math.atan2(dx, -dy) * 180) / Math.PI})`}
        />
      ))}
      {/* The lit lane last, so that its paint lies on top of the others. */}
      {[...chart.lanes]
        .sort((a, b) => Number(a.index === lit) - Number(b.index === lit))
        .map((lane) => (
          <Lane key={lane.index} lane={lane} isLit={lane.index === lit} />
        ))}
      {chart.bodies.map((placed) => (
        <World key={placed.index} {...placed} />
      ))}
      <Stamp />
    </svg>
  );
}

/** Moxa's rubber stamp: a ring, one eye and an antenna, pressed on a little askew. */
function Stamp() {
  const { x, y, r } = STAMP;
  return (
    <g class="chart-stamp" transform={`translate(${x} ${y}) rotate(-14)`}>
      <circle cx="0" cy="0" r={r - 2} />
      <circle cx="0" cy="0" r={r - 6} />
      <path d="M-14 14v-12a14 15 0 0 1 28 0v12M-6 -12l-3 -7M6 -12l3 -7M-6 9q6 5 12 0" />
      <circle cx="0" cy="-1" r="6.5" />
      <circle class="chart-stamp-dot" cx="0" cy="-1" r="2.4" />
    </g>
  );
}
