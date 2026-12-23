import './medal.css';
import type { StageResult } from '@/contracts';

export type Medal = NonNullable<StageResult['medal']>;

export const MEDAL_NAMES: Record<Medal, string> = {
  0: 'No stars',
  1: 'One star',
  2: 'Two stars',
  3: 'Three stars',
};

const STAR = 'M0-10 2.7-3.7 9.5-3.1 4.3 1.4 5.9 8.1 0 4.5-5.9 8.1-4.3 1.4-9.5-3.1-2.7-3.7z';

/** The star that medals are counted in. */
export const MedalStar = () => (
  <svg class="ui-icon" viewBox="-10.5 -11 21 21" aria-hidden="true" focusable="false">
    <path
      d={STAR}
      fill="currentColor"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linejoin="round"
    />
  </svg>
);

/** The stars of a stage, painted with an ink line. `all` also draws the ones that were missed, hollow. */
export function StageStars({ medal, all = false }: { medal: Medal; all?: boolean }) {
  const count = all ? 3 : Math.max(1, medal);
  return (
    <svg
      class="stage-stars"
      style={{ '--count': count }}
      viewBox={`0 0 ${count * 26} 26`}
      aria-hidden="true"
      focusable="false"
    >
      {Array.from({ length: count }, (_, i) => (
        <path
          key={i}
          d={STAR}
          data-won={i < medal ? '' : undefined}
          transform={`translate(${13 + i * 26} 14)`}
        />
      ))}
    </svg>
  );
}
