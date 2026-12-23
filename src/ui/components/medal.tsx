import './medal.css';
import type { StageResult } from '@/contracts';

export type Medal = NonNullable<StageResult['medal']>;

export const MEDAL_NAMES: Record<Medal, string> = {
  0: 'No medal',
  1: 'Bronze medal',
  2: 'Silver medal',
  3: 'Gold medal',
};
const METAL: Record<Medal, string> = { 0: 'none', 1: 'bronze', 2: 'silver', 3: 'gold' };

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

/** A medal on its ribbon. One to three stars on the disc say which it is without relying on colour. */
export function MedalIcon({ medal }: { medal: Medal }) {
  return (
    <svg
      class="medal"
      data-metal={METAL[medal]}
      viewBox="0 0 64 76"
      aria-hidden="true"
      focusable="false"
    >
      <path class="medal-ribbon" d="M14 0h14l8 26-12 8z" />
      <path class="medal-ribbon medal-ribbon--front" d="M50 0H36L20 28l14 8z" />
      <circle class="medal-rim" cx="32" cy="50" r="24" />
      <circle class="medal-face" cx="32" cy="50" r="19" />
      {Array.from({ length: medal }, (_, i) => (
        <path
          key={i}
          class="medal-star"
          d={STAR}
          transform={`translate(${32 + (i - (medal - 1) / 2) * 11} ${50 - (medal === 3 && i === 1 ? 5 : 0)}) scale(${medal === 1 ? 1.05 : 0.6})`}
        />
      ))}
      <path class="medal-shine" d="M17 40a19 19 0 0 1 17-9" />
    </svg>
  );
}
