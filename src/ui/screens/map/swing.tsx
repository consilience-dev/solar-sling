import type { ArchetypeId } from '@/contracts';

/**
 * How the ship flies through each kind of system, drawn over its painting. Same units as the painting. The ends stay
 * within 1.45 of the middle, so that a narrower picture does not cut the arrow off. */
export const PATHS: Record<ArchetypeId, string> = {
  sunlike: 'M-1.45 .85C-1.2 1.05-.3 1 .15.62C.72.12.55-.75-.1-.88C-.55-.96-.9-.7-.98-.35',
  redDwarf: 'M-1.45 -.2C-1.4 -.65 -.7 -.55 -.2 -.3C.3 -.05 .2 .4 .6 .35C.91 .3 .95 -.5 1.4 -.75',
  hotJupiter:
    'M-1.45 .55C-1.5 -.4 -.9 -1.05 -.1 -.98C.75 -.88 1.05 -.1 .95 .35C.92 .6 1.09 .75 1.4 .6',
  brownDwarf: 'M-1.45 .75C-1.2 1.08 -.1 1.02 .45 .72C.85 .4 .93 -.2 1.4 -.45',
  binary:
    'M-1.45-.1C-1.25-.75-.45-.6.02-.02C.4.45 1.1.3 1.05-.3C1-.95.25-1 .05-.35C-.12.2-.05.95-.6 1C-1.15 1.02-1.2.35-.95-.05',
  triple:
    'M-1.45 .65C-1.3 .75 -1.15 .1 -.95 -.25C-.65 -.75 .05 -.65 .1 0C.15 .45 -.05 .9 .4 .92C.95 .95 .95 .1 .7 -.15C.57 -.4 .9 -.95 1.4 -.8',
  redGiant:
    'M-1.45 .6C-1.6 -.3 -1.05 -1.05 0 -1.02C.95 -1 1.15 -.1 1.05 .4C1.03 .75 1.18 .95 1.4 .85',
  blueGiant: 'M-1.45 .8C-1.2 .95 -.5 1 -.05 .88C.47 .7 .76 .1 1.4 -.55',
  whiteDwarf:
    'M-1.45.75C-1 .75-.5.5 0 .45C.28.44.45.22.45 0C.45-.25.25-.45 0-.45C-.25-.45-.45-.25-.45 0C-.45.3-.2.52.2.52C.7.52 1.1.2 1.4-.2',
  protoDisk: 'M-1.45.75C-1.4.95-.5.85.2.6C1.05.25 1.15-.45.5-.55C0-.62-.65-.3-.62.02',
  supernovaRemnant: 'M-1.45.65C-1 .3-.6.3-.2.32C.3.35.35-.05.65-.25C.9-.4 1.15-.45 1.4-.5',
  pulsar:
    'M-1.45 .1C-1.3 -.55 -.75 -.65 -.42 -.35C-.1 -.05 -.5 .5 -.1 .52C.45 .55 .35 -.1 .6 -.3C.81 -.5 1.09 -.2 1.4 -.4',
  blackHole:
    'M-1.45 -.55C-1 -1.05 .55 -1 .82 -.25C1.02 .45 .3 .85 -.25 .72C-.8 .55 -.78 -.25 -.3 -.5C.15 -.7 .62 -.4 .6 0C.59 .5 1.02 .85 1.4 .75',
  xrayBinary:
    'M-1.45-.4C-1-.65-.45-.65-.05-.72C.2-.77.25-.98.5-1C.95-1.02 1.02-.55.8-.3C.65-.15.45-.1.35.1C.28.4.45.7.75.92',
  binaryBlackHole:
    'M-1.45.1C-1.2-.45-.35-.4.02.02C.35.35 1 .15.95-.4C.9-.85.2-.9.05-.35C-.05.05.1.8-.4.85C-.95.85-1.05.2-.75-.1',
  cluster:
    'M-1.45.6C-1.3.3-.9-.1-.55-.3C-.2-.45-.3.1 0 .2C.35.25.2-.4.55-.45C.85-.45.75.15 1.1.15C1.25.15 1.32-.1 1.42-.3',
  outpost: 'M-1.45.65C-1.3.2-1-.1-.62-.02',
  sgrA: 'M-1.45-.7C-.9-1.1.75-1.05.95-.3C1.1.45.35.98-.3.85C-.95.7-.95-.2-.42-.5',
};

/** The way through, as a dashed line with an arrow. */
export function Swing({ id }: { id: ArchetypeId }) {
  const d = PATHS[id];
  const marker = `swing-${id}`;
  return (
    <svg
      class="map-swing"
      viewBox="-2.03 -1.12 4.06 2.24"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <marker
          id={marker}
          viewBox="0 0 10 10"
          refX="4"
          refY="5"
          markerWidth="4.200"
          markerHeight="4.200"
          orient="auto"
        >
          <path class="map-swing-tip" d="M1 1l8 4-8 4z" />
        </marker>
      </defs>
      <path class="map-swing-under" d={d} />
      <path class="map-swing-line" d={d} marker-end={`url(#${marker})`} />
    </svg>
  );
}
