import { useId } from 'preact/hooks';

/** Sign paint, straight from the tin. Flat colours only: nothing here blends, blurs or glows. */
const PAINT = {
  ink: '#1d1642',
  cream: '#fff4e0',
  mustard: '#ffcf6b',
  amber: '#f6ad3c',
  red: '#e8485a',
  redDeep: '#cf3152',
  maroon: '#9c2148',
  teal: '#6fe3f2',
  tealLight: '#d6f9fb',
  glass: '#aeeef6',
  tealDark: '#2b9dbb',
  hull: '#b9b2e4',
  hullDark: '#5d55a6',
  /** Zib, Blorp and Moxa, in the colours of `components/crew`. */
  crew: { zib: '#6fbf4a', blorp: '#ef7a3c', moxa: '#9a5fd0' },
} as const;

const TUNING = {
  /** Width of the one dark outline. Half of it shows outside each shape. */
  outline: 7,
  /** The words climb to the right, the way a sign painter snaps the chalk line. */
  slant: -5,
  /** How far the block shade of the lettering drops, and in how many coats. */
  shade: { dx: 9, dy: 10, coats: 8 },
  /** Offset of the face colour, which leaves a cream edge on the lit side. */
  lit: { dx: 3.5, dy: 4 },
  /** The orbit the saucer is slung around: a tilted ellipse, angles in degrees clockwise from its right end. */
  orbit: { cx: 385, cy: 146, rx: 335, ry: 106, tilt: -6 },
  /** The brush lands under the saucer and runs dry at the far end. */
  stroke: { from: 200, to: -14, steps: 44 },
} as const;

/** Where each word starts, how big it is lettered, and how far each letter strays from the chalk line. */
const WORDS = {
  solar: { text: 'SOLAR', x: 142, y: 108, size: 100, dy: '0 2 -2 1 -1', rotate: '-2 1 -1 2 -1' },
  sling: { text: 'SLING', x: 112, y: 234, size: 160, dy: '0 -2 2 -1 1', rotate: '1 -1 1 -2 1' },
} as const;

const f = (n: number) => n.toFixed(1);

/** A point on the orbit, pushed outward along its normal by `off`. */
function orbitPoint(deg: number, off: number): string {
  const { cx, cy, rx, ry, tilt } = TUNING.orbit;
  const a = (deg * Math.PI) / 180;
  const t = (tilt * Math.PI) / 180;
  const nx = ry * Math.cos(a);
  const ny = rx * Math.sin(a);
  const nl = Math.hypot(nx, ny);
  const x = rx * Math.cos(a) + (nx / nl) * off;
  const y = ry * Math.sin(a) + (ny / nl) * off;
  return `${f(cx + x * Math.cos(t) - y * Math.sin(t))} ${f(cy + x * Math.sin(t) + y * Math.cos(t))}`;
}

/** A ribbon of paint along the orbit. `width` and `offset` are given along its length, 0 to 1. */
function ribbon(
  from: number,
  to: number,
  width: (t: number) => number,
  offset: (t: number) => number = () => 0,
  steps: number = TUNING.stroke.steps,
): string {
  const outer: string[] = [];
  const inner: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const deg = from + (to - from) * t;
    outer.push(orbitPoint(deg, offset(t) + width(t) / 2));
    inner.unshift(orbitPoint(deg, offset(t) - width(t) / 2));
  }
  return `M${outer.join('L')}L${inner.join('L')}Z`;
}

/** Pressure on the brush: loaded where it lands, lighter and unsteady toward the dry end. */
const pressure = (t: number) =>
  12 + 12 * Math.sin(Math.PI * t ** 1.25) - 6 * t + 1.3 * Math.sin(t * 17) + 0.7 * Math.sin(t * 41);

const STROKE = {
  body: ribbon(TUNING.stroke.from, TUNING.stroke.to, pressure),
  /** Where the paint lies thick, on the side away from the light. */
  dark: ribbon(
    180,
    4,
    (t) => pressure(0.1 + 0.8 * t) * 0.3 * Math.sin(Math.PI * t) ** 0.4,
    (t) => pressure(0.1 + 0.8 * t) * 0.35,
  ),
  /** One wet streak on the lit side. */
  light: ribbon(
    128,
    22,
    (t) => 3.4 * Math.sin(Math.PI * t) ** 0.5,
    (t) => -pressure(0.34 + 0.5 * t) * 0.24,
    24,
  ),
  /** Near the dry end the bristles part and the board shows through. */
  gaps: (
    [
      [198, 150, 1.8, -2.2],
      [201, 168, 1.5, 2.6],
      [176, 138, 1.3, 1],
    ] as const
  ).map(([from, to, wide, at]) =>
    ribbon(
      from,
      to,
      (t) => wide * Math.sin(Math.PI * Math.min(1, t * 1.6 + 0.2)) ** 0.7,
      () => at,
      12,
    ),
  ),
  /** The dry end: single hairs of the brush carry on a little further, each as far as it can. */
  hairs: (
    [
      [-4.4, 3.2, 28, -7],
      [0.4, 3.4, 44, 0],
      [5, 3, 14, 6],
    ] as const
  ).map(([at, wide, reach, splay]) =>
    ribbon(
      TUNING.stroke.from - 3,
      TUNING.stroke.from + reach,
      (t) => wide * (1 - t ** 3),
      (t) => at + splay * t,
      12,
    ),
  ),
};

/** A four-point glint, the way a sign painter dots a sky. */
function glint(x: number, y: number, r: number): string {
  const k = r * 0.17;
  return `M${x} ${y - r}Q${x + k} ${y - k} ${x + r} ${y}Q${x + k} ${y + k} ${x} ${y + r}Q${x - k} ${y + k} ${x - r} ${y}Q${x - k} ${y - k} ${x} ${y - r}Z`;
}

/** The letters of one word. Drawn once to be reused, and again wherever they serve as a stencil. */
function Letters({
  word,
  id,
  dx = 0,
  dy = 0,
}: {
  word: keyof typeof WORDS;
  id?: string;
  dx?: number;
  dy?: number;
}) {
  const w = WORDS[word];
  return (
    <text
      id={id}
      class="logo-words"
      x={w.x}
      y={w.y}
      font-size={w.size}
      transform={`translate(${dx} ${dy}) rotate(${TUNING.slant} ${w.x} ${w.y})`}
      dy={w.dy}
      rotate={w.rotate}
    >
      {w.text}
    </text>
  );
}

/** One word of the sign: outline, block shade, a two-tone face and a lit edge, each a flat coat. */
function Word({
  word,
  face,
  low,
  shade,
  split,
}: {
  word: string;
  face: string;
  low: string;
  shade: string;
  /** Outline of the lower coat of the face, in the same space as the word. */
  split: string;
}) {
  const { outline, shade: drop } = TUNING;
  const href = `#${word}`;
  const coats = Array.from({ length: drop.coats + 1 }, (_, i) => i / drop.coats);
  const at = (k: number) => `translate(${f(drop.dx * k)} ${f(drop.dy * k)})`;
  return (
    <g stroke-linejoin="round">
      <g fill={PAINT.ink} stroke={PAINT.ink} stroke-width={outline}>
        {coats.map((k) => (
          <use key={k} href={href} transform={at(k)} />
        ))}
      </g>
      <g fill={shade} stroke={shade} stroke-width="1.5">
        {coats.slice(1).map((k) => (
          <use key={k} href={href} transform={at(k)} />
        ))}
      </g>
      <use href={href} fill={PAINT.ink} stroke={PAINT.ink} stroke-width={outline} />
      <g clip-path={`url(#${word}-face)`}>
        <use href={href} fill={PAINT.cream} />
        <g clip-path={`url(#${word}-lit)`}>
          <use href={href} fill={face} />
          <path d={split} fill={low} />
        </g>
      </g>
    </g>
  );
}

/** The "Solar Sling" sign, lettered like the board outside a roadside diner, with the crew slung round it. */
export function Logo() {
  const id = useId();
  const solar = `${id}solar`;
  const sling = `${id}sling`;
  const { outline, lit } = TUNING;
  return (
    <svg class="logo" viewBox="0 0 760 270" role="img" aria-label="Solar Sling">
      {/* Stencils are real letters, not references: every browser clips to text, not all clip to <use>. */}
      <defs>
        <Letters word="solar" id={solar} />
        <Letters word="sling" id={sling} />
        <clipPath id={`${solar}-face`}>
          <Letters word="solar" />
        </clipPath>
        <clipPath id={`${sling}-face`}>
          <Letters word="sling" />
        </clipPath>
        {/* The face colour sits a little down and right, which leaves a cream edge on the lit side. */}
        <clipPath id={`${solar}-lit`}>
          <Letters word="solar" dx={lit.dx} dy={lit.dy} />
        </clipPath>
        <clipPath id={`${sling}-lit`}>
          <Letters word="sling" dx={lit.dx} dy={lit.dy} />
        </clipPath>
      </defs>

      {/* The orbit: one loaded brush stroke, landing under the saucer and running dry behind the S. */}
      <g stroke-linejoin="round">
        <g fill={PAINT.ink} stroke={PAINT.ink} stroke-width={outline}>
          <path d={STROKE.body} />
          {STROKE.hairs.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
        <g fill={PAINT.teal}>
          <path d={STROKE.body} />
          {STROKE.hairs.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
        <path d={STROKE.dark} fill={PAINT.tealDark} />
        <path d={STROKE.light} fill={PAINT.tealLight} />
        <g fill={PAINT.ink}>
          {STROKE.gaps.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
      </g>

      <Word
        word={solar}
        face={PAINT.red}
        low={PAINT.redDeep}
        shade={PAINT.maroon}
        split="M120 86Q190 80 250 80T370 68T480 60V130H120Z"
      />
      <Word
        word={sling}
        face={PAINT.mustard}
        low={PAINT.amber}
        shade={PAINT.red}
        split="M90 202Q170 190 250 190T420 172T600 158V260H90Z"
      />

      <g fill={PAINT.cream} stroke={PAINT.ink} stroke-width={outline} paint-order="stroke">
        <path d={glint(104, 44, 17)} />
        <path d={glint(566, 44, 11)} fill={PAINT.mustard} />
        <path d={glint(652, 212, 8)} />
      </g>
      {/* Dabs off the end of the brush. */}
      <g stroke={PAINT.ink} stroke-width="5" paint-order="stroke">
        <circle cx="76" cy="84" r="4" fill={PAINT.teal} />
        <circle cx="598" cy="20" r="3.4" fill={PAINT.red} />
        <circle cx="626" cy="238" r="3.4" fill={PAINT.mustard} />
      </g>

      {/* The saucer, leaning into the turn, with all three of the crew at the window. */}
      <g
        transform="translate(692 70) rotate(-24) scale(1.14)"
        stroke={PAINT.ink}
        stroke-width={outline / 1.14}
        stroke-linejoin="round"
        paint-order="stroke"
      >
        <ellipse cx="0" cy="23" rx="26" ry="10" fill={PAINT.hullDark} />
        <path d="M-52 4A52 15 0 0 0 52 4V13A52 15 0 0 1 -52 13Z" fill={PAINT.hull} />
        <ellipse cx="0" cy="4" rx="52" ry="15" fill={PAINT.cream} />
        <ellipse cx="0" cy="-1" rx="33" ry="9" fill={PAINT.red} />
        <path d="M-26 -3C-26 -45 26 -45 26 -3A26 6.5 0 0 1 -26 -3Z" fill={PAINT.glass} />
        <path
          d="M-19 -19C-18 -29 -12 -34 -5 -35"
          fill="none"
          stroke={PAINT.cream}
          stroke-width="3"
          stroke-linecap="round"
        />
        {/* Moxa stands tall at the back with her one eye; Zib and Blorp lean on the sill. */}
        <g stroke-width="3.6">
          <path d="M-8 -9C-9 -24 -6 -31 0 -31S9 -24 8 -9Z" fill={PAINT.crew.moxa} />
          <circle cx="-13" cy="-11" r="7.5" fill={PAINT.crew.zib} />
          <circle cx="13" cy="-11" r="7.5" fill={PAINT.crew.blorp} />
        </g>
        <circle cx="0" cy="-23" r="4.4" fill={PAINT.cream} stroke="none" />
        <g fill={PAINT.ink} stroke="none">
          <circle cx="0.6" cy="-22.6" r="2.2" />
          <circle cx="-15.5" cy="-12" r="1.7" />
          <circle cx="-10.5" cy="-12" r="1.7" />
          <circle cx="10.5" cy="-12" r="1.7" />
          <circle cx="15.5" cy="-12" r="1.7" />
        </g>
        <g fill={PAINT.mustard} stroke="none">
          <circle cx="-35" cy="19.5" r="3.4" />
          <circle cx="-12" cy="23.5" r="3.4" />
          <circle cx="12" cy="23.5" r="3.4" />
          <circle cx="35" cy="19.5" r="3.4" />
        </g>
      </g>
    </svg>
  );
}
