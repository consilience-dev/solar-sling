import type { ComponentChildren } from 'preact';
import type { ResourceKind } from '@/contracts';

/** Resource shapes from the art bible. Filled with `currentColor`; details are cut out in dark. */
function Svg({ children, class: extra = '' }: { children: ComponentChildren; class?: string }) {
  return (
    <svg class={`ui-icon ${extra}`} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

/** The even outline of everything drawn in the interface. */
const INK = '#1d1642';
const DARK = 'rgba(8, 8, 28, 0.75)';

/** A solid thing in three tones of `currentColor`: ink outline, face, lit upper edge, shaded lower edge. */
const Solid = ({ shape, lit, shade }: { shape: string; lit: string; shade: string }) => (
  <>
    <path fill="currentColor" stroke={INK} stroke-width="2" stroke-linejoin="round" d={shape} />
    <path fill="#fff" opacity=".55" d={lit} />
    <path fill={INK} opacity=".3" d={shade} />
  </>
);

export const DropletIcon = () => (
  <Svg>
    <path
      fill="currentColor"
      d="M12 1.8c3.6 4.7 7 8.6 7 12.6a7 7 0 0 1-14 0c0-4 3.4-7.9 7-12.600z"
    />
    <path
      fill="none"
      stroke={DARK}
      stroke-width="1.8"
      stroke-linecap="round"
      d="M8.4 14.600a3.8 3.8 0 0 0 3 3.6"
    />
  </Svg>
);
export const BurgerIcon = () => (
  <Svg>
    <path fill="currentColor" d="M2.5 10.300C2.5 5.9 6.7 3 12 3s9.5 2.9 9.5 7.300z" />
    <path
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      d="M2.8 13.200l2.3 1.3 2.3-1.3 2.3 1.3 2.3-1.3 2.3 1.3 2.3-1.3 2.3 1.3 2.3-1.3"
    />
    <path
      fill="currentColor"
      d="M2.8 17h18.400v.8a3.4 3.4 0 0 1-3.4 3.400H6.200a3.4 3.4 0 0 1-3.4-3.400z"
    />
    <g fill={DARK}>
      <ellipse cx="8" cy="7.4" rx="1.1" ry=".7" transform="rotate(-25 8 7.4)" />
      <ellipse cx="12.2" cy="5.7" rx="1.1" ry=".7" />
      <ellipse cx="16.2" cy="7.6" rx="1.1" ry=".7" transform="rotate(25 16.2 7.6)" />
    </g>
  </Svg>
);
export const HexNutIcon = () => (
  <Svg>
    <path
      fill="currentColor"
      fill-rule="evenodd"
      d="M12 1.700l8.9 5.150v10.300L12 22.300l-8.9-5.150V6.850zM12 7.700a4.3 4.3 0 1 0 0 8.6 4.3 4.3 0 0 0 0-8.600z"
    />
  </Svg>
);
export const StarIcon = () => (
  <Svg>
    <path
      fill="currentColor"
      d="M12 .8c1 6.9 4.3 10.2 11.2 11.200C16.3 13 13 16.3 12 23.2 11 16.3 7.7 13 .8 12 7.7 11 11 7.7 12 .8z"
    />
  </Svg>
);
/** A star earned in a run. The four-pointed StarIcon is the exotic matter resource. */
export const MeritStarIcon = () => (
  <Svg>
    <path
      fill="currentColor"
      stroke="currentColor"
      stroke-width="1.6"
      stroke-linejoin="round"
      d="M12 2.4l2.9 6.2 6.7.8-5 4.6 1.4 6.700L12 17.300l-6 3.4 1.4-6.7-5-4.6 6.7-.8z"
    />
  </Svg>
);
export const MedalIcon = () => (
  <Svg>
    <path
      fill="currentColor"
      stroke={INK}
      stroke-width="1.6"
      stroke-linejoin="round"
      d="M4.500 1.200h5l2.500 6 2.500-6h5l-3.700 8.300h-7.600z"
    />
    <path fill={INK} opacity=".3" d="M12 7.200l2.500-6h5l-3.700 8.300h-2.800z" />
    <circle cx="12" cy="15" r="7.200" fill="currentColor" stroke={INK} stroke-width="1.8" />
    <path
      fill={INK}
      opacity=".25"
      d="M18.300 15a6.300 6.300 0 0 1-10.800 4.400 7.500 7.500 0 0 0 8.900-9 6.300 6.300 0 0 1 1.900 4.600z"
    />
    <circle cx="10.200" cy="13.200" r="2.900" fill="#fff" opacity=".6" />
  </Svg>
);
export const ChevronIcon = () => (
  <Svg>
    <Solid
      shape="M12 3.500l9.500 9.200v6.600L12 10.600l-9.500 8.700v-6.600z"
      lit="M12 3.500l9.500 9.200v2.200L12 5.900l-9.500 9v-2.200z"
      shade="M12 10.600l9.500 8.700v-2.200L12 8.400l-9.500 8.700v2.200z"
    />
  </Svg>
);
export const PlusIcon = () => (
  <Svg>
    <Solid
      shape="M8.600 2.500h6.800v6.100h6.100v6.800h-6.100v6.100H8.600v-6.100H2.500V8.600h6.100z"
      lit="M8.600 2.500h6.800v2.100h-4.700v6.100H4.600v4.700H2.500V8.600h6.100z"
      shade="M15.400 21.500H8.600v-2.100h4.700v-6.100h6.100V8.600h2.100v6.800h-6.100z"
    />
  </Svg>
);

/** Two arrows pointing apart: a sideways dash. */
export const DodgeIcon = () => (
  <Svg>
    <path fill="currentColor" d="M9.5 4v16L1.5 12zM14.5 4v16l8-8z" />
  </Svg>
);

export const PauseIcon = () => (
  <Svg>
    <rect x="5.5" y="4" width="4.5" height="16" rx="1.2" fill="currentColor" />
    <rect x="14" y="4" width="4.5" height="16" rx="1.2" fill="currentColor" />
  </Svg>
);
export const WarningIcon = () => (
  <Svg>
    <path fill="currentColor" d="M12 2.500l10.5 18.500h-21z" />
    <path stroke={DARK} stroke-width="2.2" stroke-linecap="round" d="M12 9.500v5M12 17.900v.1" />
  </Svg>
);
/** Solid arrow: the release gains speed. */
export const GainIcon = () => (
  <Svg>
    <path fill="currentColor" d="M12 2l8.5 9.500h-5V22h-7V11.500h-5z" />
  </Svg>
);
/** Broken arrow: the release loses speed. */
export const LossIcon = () => (
  <Svg>
    <path fill="currentColor" d="M12 22l8.5-9.500h-5V10h-7v2.500h-5zM8.5 2h7v2h-7zM8.5 6h7v2h-7z" />
  </Svg>
);

export const RESOURCE_ICON: Record<ResourceKind, () => ReturnType<typeof DropletIcon>> = {
  fuel: DropletIcon,
  snacks: BurgerIcon,
  scrap: HexNutIcon,
  exotic: StarIcon,
  boost: ChevronIcon,
  hull: PlusIcon,
};
