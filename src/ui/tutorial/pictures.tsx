import type { ComponentChildren, JSX } from 'preact';
import type { HintId, Speaker } from '@/content';

/** Small drawings for the crew's notes, in the game's reserved colours. The box is 72 units wide. */
const ANCHOR = 'var(--c-anchor)';
const HAZARD = 'var(--c-hazard)';
const GAIN = 'var(--c-gain)';
const LOSS = 'var(--c-loss)';
const FUEL = 'var(--c-fuel)';
const SNACKS = 'var(--c-snacks)';
const HULL = 'var(--c-hull)';
const INK = '#14102c';

const line = {
  fill: 'none',
  'stroke-width': 3,
  'stroke-linecap': 'round',
  'stroke-linejoin': 'round',
} as const;

/** The saucer, nose up. `turn` is in degrees clockwise. */
const Ship = ({ x, y, turn = 0 }: { x: number; y: number; turn?: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${turn})`}>
    <path d="M-5.500-1a5.500 5.500 0 0 1 11 0z" fill={ANCHOR} />
    <ellipse cy="1.500" rx="11" ry="4.600" fill="#e9ecff" />
    <path d="M-10.500 2.500a10.500 4 0 0 0 21 0 12 3 0 0 1-21 0z" fill="#8d94c9" />
    <g fill={SNACKS}>
      <circle cx="-6" cy="2" r="1.1" />
      <circle cy="3" r="1.1" />
      <circle cx="6" cy="2" r="1.1" />
    </g>
  </g>
);
const Star = ({
  x,
  y,
  r,
  color = '#ffd98a',
}: {
  x: number;
  y: number;
  r: number;
  color?: string;
}) => (
  <>
    <circle cx={x} cy={y} r={r * 1.45} fill={color} opacity="0.22" />
    <circle cx={x} cy={y} r={r} fill={color} />
  </>
);
const Hole = ({ x, y, r }: { x: number; y: number; r: number }) => (
  <>
    <circle cx={x} cy={y} r={r + 3} fill="none" stroke="#ffb27a" stroke-width="2.5" />
    <circle cx={x} cy={y} r={r} fill="#02020c" />
  </>
);
const Rock = ({ x, y, r }: { x: number; y: number; r: number }) => (
  <path
    transform={`translate(${x} ${y}) scale(${r / 10})`}
    d="M-9-3-3-10 6-8 10 1 5 9-5 8-10 3z"
    fill="#b79c8c"
    stroke={INK}
    stroke-width="1.5"
  />
);
/** Arrow along a path. The head is drawn at (x, y), pointing `turn` degrees clockwise from up. */
const Arrow = ({
  d,
  x,
  y,
  turn,
  color,
}: {
  d: string;
  x: number;
  y: number;
  turn: number;
  color: string;
}) => (
  <>
    <path {...line} d={d} stroke={color} />
    <path d="M0-6 5 3H-5z" fill={color} transform={`translate(${x} ${y}) rotate(${turn})`} />
  </>
);
const Cross = ({ x, y, r }: { x: number; y: number; r: number }) => (
  <path
    {...line}
    stroke-width="4"
    stroke={LOSS}
    d={`M${x - r} ${y - r}l${2 * r} ${2 * r}m0-${2 * r}l-${2 * r} ${2 * r}`}
  />
);

const PICTURES: Record<HintId, () => JSX.Element> = {
  beam: () => (
    <>
      <path d="M36 36 62 4l8 9zM36 36 10 68l-8-9z" fill={HAZARD} opacity="0.75" />
      <Star x={36} y={36} r={7} color="#cfe6ff" />
      <Arrow d="M16 26A22 22 0 0 1 32 14" x={33} y={14} turn={80} color="#fff" />
      <Ship x={58} y={52} turn={-20} />
    </>
  ),
  flare: () => (
    <>
      <Star x={14} y={58} r={14} color="#ff8a70" />
      <path {...line} stroke={HAZARD} stroke-width="5" d="M28 26A36 36 0 0 1 48 48" />
      <path {...line} stroke={HAZARD} stroke-dasharray="1 6" d="M32 12A52 52 0 0 1 62 44" />
      <Ship x={58} y={16} turn={40} />
    </>
  ),
  belt: () => (
    <>
      <Rock x={12} y={40} r={9} />
      <Rock x={27} y={30} r={6} />
      <Rock x={60} y={30} r={9} />
      <Rock x={62} y={50} r={5} />
      <Arrow d="M43 48V16" x={43} y={12} turn={0} color={GAIN} />
      <Ship x={43} y={58} />
    </>
  ),
  shell: () => (
    <>
      <circle cx="26" cy="46" r="21" fill="none" stroke={HAZARD} stroke-width="5" opacity="0.9" />
      <circle cx="26" cy="46" r="13" fill="none" stroke={HAZARD} stroke-width="2" opacity="0.5" />
      <Star x={26} y={46} r={4} color="#cfe6ff" />
      <Ship x={49} y={23} turn={45} />
      <Arrow d="M55 17 62 10" x={64} y={8} turn={45} color={GAIN} />
    </>
  ),
  jet: () => (
    <>
      <path d="M34 50 24 2h24z" fill="#a98bff" opacity="0.7" />
      <ellipse cx="36" cy="54" rx="26" ry="8" fill="none" stroke="#ffb27a" stroke-width="4" />
      <circle cx="36" cy="54" r="7" fill="#02020c" />
      <Arrow d="M36 26V12" x={36} y={9} turn={0} color={GAIN} />
      <Ship x={36} y={33} />
    </>
  ),
  heat: () => (
    <>
      <Star x={4} y={36} r={24} />
      <path {...line} stroke={HAZARD} d="M40 18q5 6 0 12t0 12 0 12M50 22q4 5 0 10t0 10 0 8" />
      <Ship x={61} y={36} />
    </>
  ),
  horizon: () => (
    <>
      <circle
        cx="36"
        cy="36"
        r="26"
        fill="none"
        stroke={ANCHOR}
        stroke-width="2.5"
        stroke-dasharray="5 5"
      />
      <Hole x={36} y={36} r={11} />
      <Cross x={36} y={36} r={5} />
      <Ship x={60} y={26} turn={-20} />
    </>
  ),
  spiral: () => (
    <>
      <path
        {...line}
        stroke={LOSS}
        d="M62 36a26 26 0 0 1-26 26 23 23 0 0 1-22-24 19 19 0 0 1 20-18 15 15 0 0 1 14 14"
      />
      <Hole x={35} y={38} r={6} />
      <Ship x={62} y={28} turn={0} />
    </>
  ),
  spin: () => (
    <>
      <Hole x={36} y={36} r={9} />
      <Arrow d="M36 20a16 16 0 0 1 16 16" x={52} y={38} turn={180} color="#fff" />
      <Arrow d="M10 36A26 26 0 0 1 36 10" x={39} y={10} turn={90} color={GAIN} />
      <Ship x={12} y={44} turn={8} />
    </>
  ),
  kiosk: () => (
    <>
      <path d="M14 26h44l5 12H9z" fill={SNACKS} />
      <path d="M20 26h9l-2 12h-9zM38 26h9l3 12h-9z" fill="#fff" />
      <path d="M14 38h44v20H14z" fill="#5b4bb0" />
      <path d="M20 43h20v9H20z" fill="#fff3c4" />
      <path {...line} stroke={ANCHOR} stroke-width="2.5" d="M36 10v14" />
      <circle cx="36" cy="9" r="5" fill="none" stroke={ANCHOR} stroke-width="2.5" />
    </>
  ),
  dust: () => (
    <>
      <g fill="#c98a5e">
        <circle cx="24" cy="26" r="13" opacity="0.75" />
        <circle cx="41" cy="20" r="11" opacity="0.6" />
        <circle cx="38" cy="33" r="12" opacity="0.7" />
      </g>
      <Arrow d="M44 60Q62 50 60 26" x={60} y={22} turn={-4} color={GAIN} />
      <Ship x={36} y={61} turn={50} />
    </>
  ),
  darkCloud: () => (
    <>
      <g fill="#5a4d9c" stroke="#a79be6" stroke-width="1.5">
        <circle cx="26" cy="24" r="14" />
        <circle cx="44" cy="20" r="12" />
        <circle cx="42" cy="33" r="13" />
      </g>
      <Arrow d="M36 50v-8" x={36} y={39} turn={0} color={LOSS} />
      <Ship x={36} y={60} />
    </>
  ),
  flyby: () => (
    <>
      <circle cx="36" cy="32" r="25" fill="none" stroke={GAIN} stroke-width="3" />
      <circle cx="36" cy="32" r="11" fill="#7d8fd6" />
      <path d="M27 26q9 5 18 1M26 35q10 5 20 0" {...line} stroke="#5566b4" stroke-width="2" />
      <Ship x={54} y={50} turn={-10} />
    </>
  ),
  demolition: () => (
    <>
      <Rock x={48} y={24} r={13} />
      <path {...line} stroke={SNACKS} d="M30 14l4 6M26 28h7M66 8l-5 5M60 44l-3-6M44 4v6" />
      <Arrow d="M10 60 25 45" x={28} y={42} turn={45} color={ANCHOR} />
      <Ship x={12} y={58} turn={45} />
    </>
  ),
  flow: () => (
    <>
      <path {...line} stroke={ANCHOR} d="M8 24q12-9 24 0t30-2M6 40q12-9 24 0" opacity="0.8" />
      <path {...line} stroke={ANCHOR} d="M10 56q12-9 24 0t28-3" opacity="0.5" />
      <Ship x={48} y={40} turn={90} />
    </>
  ),
  snacks: () => (
    <>
      <path d="M14 30a18 14 0 0 1 36 0z" fill={SNACKS} />
      <path d="M12 32h40v4H12z" fill={GAIN} />
      <path d="M13 37h38v5H13z" fill="#8a4a2f" />
      <path d="M14 43h36v3a7 7 0 0 1-7 7H21a7 7 0 0 1-7-7z" fill={SNACKS} />
      <path d="M53 46h7v7h7v7h-7v7h-7v-7h-7v-7h7z" fill={HULL} stroke={INK} stroke-width="2" />
    </>
  ),
  overheat: () => (
    <>
      <circle cx="36" cy="36" r="8" fill="#5fa8ff" />
      <path {...line} stroke={ANCHOR} d="M36 14a22 22 0 1 1-20 13" />
      <path {...line} stroke={LOSS} d="M43 31l7-5M56 23l6-4" />
      <path {...line} stroke={HAZARD} stroke-width="2.5" d="M51 17l1 6-3 3M58 28l-5-1" />
      <Ship x={18} y={22} turn={30} />
    </>
  ),
  finale: () => (
    <>
      <Hole x={22} y={44} r={12} />
      <path d="M46 22h20l-2 5H48z" fill={SNACKS} />
      <path d="M46 29h20v3H46z" fill={LOSS} />
      <path d="M47 34h18l-2 5H49z" fill={SNACKS} />
      <Arrow d="M50 58A32 32 0 0 1 24 70" x={21} y={69} turn={-85} color={FUEL} />
      <Ship x={54} y={52} turn={-150} />
    </>
  ),
};

export function HintPicture({ id }: { id: HintId }) {
  const Picture = PICTURES[id];
  return (
    <svg class="tut-picture" viewBox="0 0 72 72" aria-hidden="true">
      <Picture />
    </svg>
  );
}

const Eye = ({ x, y, r }: { x: number; y: number; r: number }) => (
  <>
    <circle cx={x} cy={y} r={r} fill="#fff" />
    <circle cx={x + r * 0.15} cy={y} r={r * 0.52} fill={INK} />
  </>
);

/** Zib has one big eye and an antenna, Moxa has glasses, Blorp is mostly mouth. */
const FACES: Record<Speaker, { name: string; face: ComponentChildren }> = {
  pilot: {
    name: 'Zib',
    face: (
      <>
        <path {...line} stroke="#8ff0b8" stroke-width="2.5" d="M20 10V4" />
        <circle cx="20" cy="4" r="2.5" fill={SNACKS} />
        <ellipse cx="20" cy="23" rx="14" ry="14" fill="#8ff0b8" />
        <Eye x={20} y={20} r={7} />
        <path {...line} stroke={INK} stroke-width="2" d="M14 31q6 4 12 0" />
      </>
    ),
  },
  navigator: {
    name: 'Moxa',
    face: (
      <>
        <path d="M6 12 14 6h12l8 6v14q-3 12-14 12T6 26z" fill="#c9a8ff" />
        <Eye x={13} y={20} r={4.5} />
        <Eye x={27} y={20} r={4.5} />
        <g fill="none" stroke={INK} stroke-width="1.8">
          <circle cx="13" cy="20" r="5.6" />
          <circle cx="27" cy="20" r="5.6" />
          <path d="M18.600 19h2.800" />
        </g>
        <path {...line} stroke={INK} stroke-width="2" d="M16 32h8" />
      </>
    ),
  },
  hungry: {
    name: 'Blorp',
    face: (
      <>
        <path d="M4 26Q4 8 20 8t16 18-16 12S4 40 4 26z" fill="#ffb27a" />
        <Eye x={13} y={15} r={3.8} />
        <Eye x={26} y={14} r={4.6} />
        <path d="M9 23h22q-1 11-11 11T9 23z" fill={INK} />
        <path d="M13 23h5v3.500zM22 23h5l-2.500 3.500z" fill="#fff" />
        <ellipse cx="20" cy="31.500" rx="5" ry="2.200" fill={LOSS} />
      </>
    ),
  },
};
export const speakerName = (speaker: Speaker): string => FACES[speaker].name;

export function Portrait({ speaker }: { speaker: Speaker }) {
  return (
    <svg class="tut-portrait" viewBox="0 0 40 40" aria-hidden="true">
      {FACES[speaker].face}
    </svg>
  );
}
