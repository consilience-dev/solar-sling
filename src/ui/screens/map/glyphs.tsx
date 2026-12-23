import type { ArchetypeId } from '@/contracts';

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

const STAR =
  'M12 1.800l3.100 6.700 7.300.9-5.400 5 1.400 7.200L12 18l-6.400 3.600L7 14.400l-5.400-5 7.300-.9z';
export const Star = () => (
  <svg class="map-star" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d={STAR} />
  </svg>
);

/** Risk is printed as on any menu: in chillies. */
export const Chilli = () => (
  <svg viewBox="0 0 16 20" aria-hidden="true" focusable="false">
    <path d="M3.500 6.500C6 4 12 4.500 13.500 7.500c1 5-3 10-10.500 11.500 3-3.500 2.500-7 .5-12.500z" />
    <path class="map-stalk" d="M8 5.500C8 3 9 1.500 11.500 1" />
  </svg>
);
export const Boost = () => (
  <svg viewBox="0 0 16 20" aria-hidden="true" focusable="false">
    <path d="M8 1l7 8.500h-4V19H5V9.500H1z" />
  </svg>
);
