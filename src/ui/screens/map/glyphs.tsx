import type { ComponentChildren } from 'preact';
import type { ArchetypeId } from '@/contracts';

/** One small drawing per kind of system, on a 32-unit grid. Strokes use `currentColor`. */
const dot = (cx: number, cy: number, r: number, opacity = 1) => (
  <circle cx={cx} cy={cy} r={r} fill="currentColor" stroke="none" opacity={opacity} />
);
const ring = (cx: number, cy: number, r: number, dash?: string) => (
  <circle cx={cx} cy={cy} r={r} stroke-dasharray={dash} />
);
/** Short rays between two radii. */
const rays = (count: number, from: number, to: number, turn = 0) => (
  <path
    d={Array.from({ length: count }, (_, i) => {
      const a = ((i + turn) / count) * Math.PI * 2;
      const at = (r: number) =>
        `${(16 + Math.sin(a) * r).toFixed(1)} ${(16 - Math.cos(a) * r).toFixed(1)}`;
      return `M${at(from)}L${at(to)}`;
    }).join('')}
  />
);

const GLYPHS: Record<ArchetypeId, ComponentChildren> = {
  sunlike: (
    <>
      {dot(16, 16, 5.5)}
      {rays(8, 8.5, 11.5)}
    </>
  ),
  redDwarf: (
    <>
      {dot(16, 16, 3.6)}
      {ring(16, 16, 7)}
      {ring(16, 16, 10.5)}
      {dot(21, 11, 1.7)}
      {dot(7.5, 22, 1.7)}
    </>
  ),
  hotJupiter: (
    <>
      <path d="M4 5a15 15 0 0 1 0 22" fill="currentColor" stroke="none" />
      <circle cx="19.5" cy="16" r="7" />
      <path d="M12.9 13.500h13.200M13 18.500h13" />
    </>
  ),
  brownDwarf: (
    <>
      <circle cx="16" cy="16" r="7.5" stroke-dasharray="3 2.2" />
      {dot(16, 16, 3.5, 0.55)}
      {dot(27, 10, 1.6)}
    </>
  ),
  binary: (
    <>
      <path d="M16 16c-4-6-12-6-12 0s8 6 12 0 12-6 12 0-8 6-12 0z" />
      {dot(9, 16, 3.4)}
      {dot(23, 16, 3.4)}
    </>
  ),
  triple: (
    <>
      {ring(12.5, 18, 7.5, '3 2')}
      {dot(9.3, 20.5, 3)}
      {dot(15.8, 15.5, 3)}
      {dot(25.5, 7.5, 3.4)}
    </>
  ),
  redGiant: (
    <>
      {dot(16, 16, 9.5)}
      {rays(12, 11.8, 13.6)}
    </>
  ),
  blueGiant: (
    <>
      <path
        d="M16 2l3 9.500L28.500 9l-7 7 7 7-9.500-2.500L16 30l-3-9.500L3.500 23l7-7-7-7 9.500 2.500z"
        fill="currentColor"
        stroke="none"
      />
    </>
  ),
  whiteDwarf: (
    <>
      {dot(16, 16, 2.8)}
      <circle cx="16" cy="16" r="9.5" stroke-width="3" stroke-dasharray="1.6 2.6 3 2" />
    </>
  ),
  protoDisk: (
    <>
      {dot(16, 16, 3)}
      <g transform="rotate(-20 16 16)">
        <ellipse cx="16" cy="16" rx="8" ry="3.4" />
        <ellipse cx="16" cy="16" rx="13.5" ry="6" />
      </g>
    </>
  ),
  supernovaRemnant: (
    <>
      {dot(16, 16, 1.8)}
      <path d="M16 4.500l3.500 3 4.700-.5.6 4.700 3.200 4.300-3.200 3.500-.3 4.700-4.800.6L16 28l-3.700-3.200-4.700-.4-.5-4.800L4 16l3.200-4.200.3-4.700 4.900.5z" />
      {rays(6, 5.5, 8, 0.5)}
    </>
  ),
  pulsar: (
    <>
      {dot(16, 16, 3)}
      <path
        d="M17.500 13.500L22 2.500l5.500 3.200zM14.500 18.500L10 29.500l-5.500-3.200z"
        fill="currentColor"
        stroke="none"
      />
      <path d="M8 13a8.500 8.500 0 0 1 5-5M24 19a8.500 8.500 0 0 1-5 5" />
    </>
  ),
  blackHole: (
    <>
      <circle cx="16" cy="16" r="6.500" fill="#05051a" stroke-width="2.4" />
      <path d="M3 18.500c3.500 4.500 22.500 4.500 26 0" />
      <path d="M8.800 12.500c-3 .8-5.200 2-5.800 3.200M23.200 12.500c3 .8 5.200 2 5.800 3.200" />
    </>
  ),
  xrayBinary: (
    <>
      {dot(9.5, 19.5, 5.5)}
      <path d="M14 16.500c2.500-1.800 4-2.500 6-3" stroke-width="2.6" />
      <circle cx="22.500" cy="12.500" r="2.600" fill="#05051a" />
      <path d="M20.500 7.500L18 2.500M24.500 17.500l2.500 5" />
    </>
  ),
  binaryBlackHole: (
    <>
      <circle cx="11" cy="16" r="4.200" fill="#05051a" stroke-width="2.200" />
      <circle cx="21" cy="16" r="4.200" fill="#05051a" stroke-width="2.200" />
      <path d="M5 7.500a15 15 0 0 1 22 0M5 24.500a15 15 0 0 0 22 0M9 10.300a10 10 0 0 1 14 0M9 21.700a10 10 0 0 0 14 0" />
    </>
  ),
  cluster: (
    <>
      {dot(16, 15, 3.4)}
      {dot(9, 10, 2.2)}
      {dot(22.5, 8.5, 2.6)}
      {dot(24, 18.5, 1.9)}
      {dot(18.5, 24, 2.6)}
      {dot(9, 21, 2.7)}
      {dot(4.8, 15.5, 1.3)}
      {dot(15.5, 5.5, 1.4)}
    </>
  ),
  outpost: (
    <>
      <path d="M6 14.500h20l-1.800-6.500H7.800z" fill="currentColor" stroke="none" />
      <path d="M8.500 15v10.500h15V15M8.500 20h15" />
      <path d="M16 8V4M13.500 4h5" />
    </>
  ),
  sgrA: (
    <>
      <circle cx="16" cy="16" r="6" fill="#05051a" stroke-width="2.600" />
      <circle cx="16" cy="16" r="10.500" stroke-dasharray="14 3 6 3" />
      {rays(4, 12.5, 15.5, 0.5)}
    </>
  ),
};

/** Tint per kind: roughly the colour of the thing itself. */
export const ARCHETYPE_TINT: Record<ArchetypeId, string> = {
  sunlike: '#ffe08a',
  redDwarf: '#ff9a7a',
  hotJupiter: '#ffb072',
  brownDwarf: '#d79ab4',
  binary: '#ffd49a',
  triple: '#ffdcb0',
  redGiant: '#ff8a5c',
  blueGiant: '#9fc4ff',
  whiteDwarf: '#e6efff',
  protoDisk: '#ffc08f',
  supernovaRemnant: '#ff9fc0',
  pulsar: '#a9d8ff',
  blackHole: '#ffb866',
  xrayBinary: '#c9b0ff',
  binaryBlackHole: '#d9a8ff',
  cluster: '#cfe0ff',
  outpost: '#ffd35c',
  sgrA: '#ffcf8a',
};

export function Glyph({ id }: { id: ArchetypeId }) {
  return (
    <svg
      class="map-glyph"
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {GLYPHS[id]}
    </svg>
  );
}

/** The crew's ride, for "you are here". */
export function SaucerMark() {
  return (
    <svg class="map-saucer" viewBox="0 0 48 30" aria-hidden="true" focusable="false">
      <path d="M15 13a9 9.500 0 0 1 18 0z" fill="#9fe8ff" stroke="#12103a" stroke-width="1.600" />
      <circle cx="21" cy="10.500" r="2.300" fill="#7ed06a" />
      <circle cx="27" cy="10.500" r="2.300" fill="#ff8a5c" />
      <ellipse
        cx="24"
        cy="17.500"
        rx="21.500"
        ry="7.500"
        fill="#cfd2f0"
        stroke="#12103a"
        stroke-width="1.600"
      />
      <path d="M4 18.500c5 5.500 35 5.500 40 0-3 7-10 9-20 9S7 25.500 4 18.500z" fill="#8583c8" />
      <g fill="#ffb056">
        <circle cx="9" cy="17.500" r="1.700" />
        <circle cx="19" cy="20.500" r="1.700" />
        <circle cx="29" cy="20.500" r="1.700" />
        <circle cx="39" cy="17.500" r="1.700" />
      </g>
    </svg>
  );
}

/** Life ring, for routes the rescue rule put on the map. */
export function LifeRing() {
  return (
    <svg class="map-lifering" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="7.500" fill="none" stroke="#fff6e8" stroke-width="5.500" />
      <circle
        cx="12"
        cy="12"
        r="7.500"
        fill="none"
        stroke="#ff5a4a"
        stroke-width="5.500"
        stroke-dasharray="5.900 5.880"
      />
      <circle cx="12" cy="12" r="10.600" fill="none" stroke="#2a0d24" stroke-width="1" />
    </svg>
  );
}

/** Outline by family, so kinds can be told apart before their glyph can be read. On a 64-unit grid. */
const SHAPES = {
  /** One star: a circle. */
  single: 'M32 3a29 29 0 1 1 0 58a29 29 0 1 1 0-58z',
  /** Several stars: a rounded diamond. */
  several:
    'M27 4.500a7 7 0 0 1 10 0L59.500 27a7 7 0 0 1 0 10L37 59.500a7 7 0 0 1-10 0L4.500 37a7 7 0 0 1 0-10z',
  /** Dead and dense: a hexagon. */
  dense: 'M32 2l26 15v30L32 62 6 47V17z',
  /** Gas and crowds: a cloud with eight lobes. */
  cloud:
    'M23 7a11 11 0 0 1 18 0a11 11 0 0 1 14 11a11 11 0 0 1 3 17a11 11 0 0 1-7 15a11 11 0 0 1-15 8a11 11 0 0 1-15-1a11 11 0 0 1-12-10a11 11 0 0 1-4-16a11 11 0 0 1 5-15a11 11 0 0 1 13-9z',
  /** Somewhere to stop: a square. */
  stop: 'M14 5h36a9 9 0 0 1 9 9v36a9 9 0 0 1-9 9H14a9 9 0 0 1-9-9V14a9 9 0 0 1 9-9z',
};
const FAMILY: Record<ArchetypeId, keyof typeof SHAPES> = {
  sunlike: 'single',
  redDwarf: 'single',
  hotJupiter: 'single',
  brownDwarf: 'single',
  redGiant: 'single',
  blueGiant: 'single',
  binary: 'several',
  triple: 'several',
  protoDisk: 'cloud',
  supernovaRemnant: 'cloud',
  cluster: 'cloud',
  whiteDwarf: 'dense',
  pulsar: 'dense',
  blackHole: 'dense',
  xrayBinary: 'dense',
  binaryBlackHole: 'dense',
  sgrA: 'dense',
  outpost: 'stop',
};
export function Shape({ id }: { id: ArchetypeId }) {
  return (
    <svg class="map-shape" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <path d={SHAPES[FAMILY[id]]} />
    </svg>
  );
}

const STAR =
  'M12 1.800l3.100 6.700 7.300.9-5.400 5 1.400 7.200L12 18l-6.400 3.600L7 14.400l-5.400-5 7.300-.9z';
export const Star = () => (
  <svg class="map-star" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d={STAR} />
  </svg>
);
