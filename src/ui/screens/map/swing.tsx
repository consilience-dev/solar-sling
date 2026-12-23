import type { ArchetypeId } from '@/contracts';
import { flightOf } from './flight';

const lineOf = (id: ArchetypeId) =>
  `M${flightOf(id)
    .map(([x, y]) => `${x.toFixed(3)} ${y.toFixed(3)}`)
    .join('L')}`;

/** The way through, as a dashed line with an arrow. */
export function Swing({ id }: { id: ArchetypeId }) {
  const d = lineOf(id);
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
