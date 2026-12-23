import { REASON_NAMES, type Reason } from '@/content';
import type { GalaxyMap, MapNode, RunState } from '@/contracts';
import { BurgerIcon, PlusIcon, RESOURCE_ICON } from '../../components/icons';
import { lightSpeed, type Stake, stakeOf } from './stake';

const TUNING = {
  /** The bar is full at 99.99 per cent of light speed, the last rung. */
  topW: 4.9517,
};

/** One solid sign per headline: a comet, a plaster, a cut stone. */
const SIGNS: Record<Reason, preact.JSX.Element> = {
  fast: (
    <>
      <path class="sign-dark" d="M2 27L20 9l4 4L8 30zM2 17L15 5l3 3L4 21zM12 31L26 18l4 3-14 11z" />
      <circle class="sign-base" cx="28" cy="11" r="9" />
      <path class="sign-light" d="M21 9a7.500 7.500 0 0 1 11-4.500a10 10 0 0 0-11 4.500z" />
    </>
  ),
  safe: (
    <g transform="rotate(-32 20 18)">
      <rect class="sign-base" x="1.500" y="9.500" width="37" height="17" rx="8.500" />
      <rect class="sign-light" x="13" y="9.500" width="14" height="17" />
      <path
        class="sign-dark"
        d="M18.200 12.500h3.600v3.700h3.700v3.600h-3.700v3.700h-3.600v-3.700h-3.700v-3.600h3.700z"
      />
    </g>
  ),
  rich: (
    <>
      <path class="sign-base" d="M9 4h22l7 10-18 19L2 14z" />
      <path class="sign-dark" d="M28 14h10L20 33z" />
      <path class="sign-light" d="M9 4h11l-8 10H2z" />
    </>
  ),
};
export const Sign = ({ reason }: { reason: Reason }) => (
  <svg
    class={`map-sign map-sign--${reason}`}
    viewBox="-1 0 42 37"
    aria-hidden="true"
    focusable="false"
  >
    {SIGNS[reason]}
  </svg>
);

/** Speed now, and the piece a par flight would add. */
function SpeedStep({ from, to }: { from: number; to: number }) {
  const share = (w: number) => `${((Math.min(w, TUNING.topW) / TUNING.topW) * 100).toFixed(1)}%`;
  return (
    <span
      class="map-step"
      role="img"
      aria-label={`From ${lightSpeed(from)} to about ${lightSpeed(to)}`}
    >
      <b class="ui-num">{lightSpeed(from)}</b>
      <span class="map-step-bar">
        <i style={{ width: share(to) }} />
        <i style={{ width: share(from) }} />
      </span>
      <b class="ui-num">{lightSpeed(to)}</b>
    </span>
  );
}

function Hull({ now, max }: { now: number; max: number }) {
  return (
    <span class="map-hull" role="img" aria-label={`Hull: ${now} of ${max}`}>
      <b>Hull</b>
      {Array.from({ length: max }, (_, i) => (
        <i key={i} class={i < now ? 'is-on' : ''}>
          <PlusIcon />
        </i>
      ))}
    </span>
  );
}

function Prize({ kind, text }: NonNullable<Stake['prize']>) {
  const Icon = RESOURCE_ICON[kind];
  return (
    <span class="map-prize">
      <i style={{ color: `var(--c-${kind})` }}>
        <Icon />
      </i>
      <span>{text}</span>
    </span>
  );
}

/** Why to go there: the headline, four words, and what the crew has now against what it could have. */
export function Why({ node, map, run }: { node: MapNode; map: GalaxyMap; run: RunState }) {
  const { reason, text, speed, hull, prize } = stakeOf(node, map, run);
  const last = node.archetype === 'sgrA';
  return (
    <span class={`map-why map-why--${last ? 'diner' : reason}`}>
      <b class="map-headline">
        {last ? <BurgerIcon /> : <Sign reason={reason} />}
        {last ? 'The Diner' : REASON_NAMES[reason]}
      </b>
      <span class="map-stake">{text}</span>
      {speed && <SpeedStep {...speed} />}
      {hull && <Hull {...hull} />}
      {prize && <Prize {...prize} />}
    </span>
  );
}
