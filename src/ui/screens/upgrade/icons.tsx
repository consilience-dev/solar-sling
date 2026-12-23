/** Pictures for the cards: two-tone line drawings that take the card's accent through `currentColor`. */
import type { ComponentChildren } from 'preact';

/** Class names: `s` solid stroke, `f` soft fill, `w` white detail, `b` full-strength fill. */
const ICONS: Record<string, ComponentChildren> = {
  // Upgrades
  anchor: (
    <>
      <circle class="f s" cx="16" cy="42" r="9" />
      <path class="s dash" d="M16 21a21 21 0 0 1 21 21" />
      <path class="s dash" d="M16 10a32 32 0 0 1 32 32" />
      <path class="w" d="M22 36L45 13" />
      <path class="b" d="M50 8l-3.500 11.500-8-8z" />
    </>
  ),
  coolant: (
    <>
      <path class="s" d="M47.500 40.500A19 19 0 1 1 49 24" />
      <path class="b" d="M53.500 17.500l-2.500 12-9.500-6.500z" />
      <path class="w" d="M30 20v24M19.600 26l20.800 12M40.400 26L19.600 38" />
      <path class="w thin" d="M26 22l4 4 4-4M26 42l4-4 4 4" />
    </>
  ),
  thrusters: (
    <>
      <path class="f s" d="M22 12h16l5 16H17z" />
      <path class="s" d="M20 28h20l-3 6H23z" />
      <path class="b" d="M30 56c-5-6-6-11-4.500-18h9C36 45 35 50 30 56z" />
      <path class="w" d="M12 40c-3 3-4 6-4 10M48 40c3 3 4 6 4 10" />
    </>
  ),
  efficiency: (
    <>
      <path class="f s" d="M28 8c8 11 15 18 15 28a15 15 0 0 1-30 0C13 26 20 19 28 8z" />
      <path class="w" d="M20 36a8 8 0 0 0 7 8" />
      <path class="s" d="M50 12v18" />
      <path class="b" d="M50 40l-6.500-10h13z" />
    </>
  ),
  tank: (
    <>
      <rect class="s" x="16" y="13" width="28" height="41" rx="8" />
      <path class="f" d="M17 31q6.500-5 13 0t13 0v15a7 7 0 0 1-7 7H24a7 7 0 0 1-7-7z" />
      <path class="s" d="M17 31q6.500-5 13 0t13 0" />
      <path class="b" d="M24 6h12v7H24z" />
      <path class="w" d="M30 38v10M25 43h10" />
    </>
  ),
  plating: (
    <>
      <path class="f s" d="M30 6l20 7v15c0 13-8 21-20 27C18 49 10 41 10 28V13z" />
      <path class="s thin" d="M30 6v49M10 29h40" />
      <g class="b">
        <circle cx="18" cy="19" r="2.200" />
        <circle cx="42" cy="19" r="2.200" />
        <circle cx="20" cy="37" r="2.200" />
        <circle cx="40" cy="37" r="2.200" />
      </g>
    </>
  ),
  heatShield: (
    <>
      <path
        class="f s"
        d="M17 54h22c1-8 8-13 8-24V17a5 5 0 0 0-10 0v8-10a10 10 0 0 0-20 0v13c0 12-2 18 0 26z"
        transform="translate(-2 0)"
      />
      <path class="s" d="M14 46h24" />
      <path class="w" d="M24 34c-4-4 2-7-1-12 5 2 8 7 5 12" />
      <path class="s thin" d="M52 12c-3 3 3 5 0 9M52 26c-3 3 3 5 0 9" />
    </>
  ),
  scoop: (
    <>
      <path class="f s" d="M8 20h30c0 14-7 22-15 22S8 34 8 20z" />
      <path class="s" d="M35 32l17 17" />
      <g class="b">
        <circle cx="16" cy="11" r="3" />
        <circle cx="27" cy="8" r="2.200" />
        <circle cx="33" cy="14" r="2.600" />
      </g>
      <path class="w" d="M15 27c1 4 3 7 6 8" />
    </>
  ),
  pantry: (
    <>
      <rect class="f s" x="11" y="8" width="38" height="46" rx="5" />
      <path class="s" d="M11 24h38M11 39h38" />
      <path class="b" d="M16 24c0-6 3-8 6-8s6 2 6 8zM33 24V14h9v10z" />
      <path
        class="w"
        d="M17 36v-6h8v6M31 36a5 5 0 0 1 10 0zM18 51v-6M24 51v-8M30 51v-6M36 51v-8M42 51v-6"
      />
    </>
  ),
  hydroponics: (
    <>
      <path class="s" d="M12 40h36l-4 14H16z" />
      <path class="w" d="M30 40V22" />
      <path class="f s" d="M30 30C16 32 11 24 11 15c11-1 19 4 19 15z" />
      <path class="f s" d="M30 24C29 13 36 6 48 7c1 11-6 18-18 17z" />
      <path class="w thin" d="M20 22l10 8M39 15l-9 9" />
      <path class="s thin" d="M20 47h20" />
    </>
  ),
  predictor: (
    <>
      <path class="s" d="M16 48h28l4 7H12z" />
      <circle class="f s" cx="30" cy="29" r="20" />
      <path class="w dots" d="M17 36c5 2 11-1 14-7s7-9 12-8" />
      <path class="b" d="M46 17l1 9-8-4z" />
      <path class="w thin" d="M18 21a14 14 0 0 1 8-6" />
    </>
  ),
  injector: (
    <>
      <path class="f s" d="M22 24h16l4 8v18a5 5 0 0 1-5 5H23a5 5 0 0 1-5-5V32z" />
      <path class="s" d="M24 24v-6h12v6" />
      <path class="b" d="M28 18l1-12h2l1 12z" />
      <path
        class="w"
        d="M30 32c6 6 7 9 5 13a5.600 5.600 0 0 1-10 0c-1-3 1-4 2-6 1 1 2 1 2 2 1-3 1-5 1-9z"
      />
    </>
  ),
  deflector: (
    <>
      <path class="s" d="M36 6c10 12 10 36 0 48" />
      <path class="s thin" d="M43 12c6 10 6 26 0 36" />
      <path class="f s" d="M8 30c0-5 5-9 11-9s11 4 11 9-5 7-11 7S8 35 8 30z" />
      <path class="w thin" d="M12 28c1-2 3-3 5-3" />
      <g class="b">
        <circle cx="53" cy="16" r="2.400" />
        <circle cx="56" cy="29" r="1.800" />
        <circle cx="52" cy="42" r="2.400" />
      </g>
    </>
  ),
  // Perks
  secondBreakfast: (
    <>
      <circle class="s" cx="30" cy="31" r="22" />
      <path
        class="f s"
        d="M18 30c-1-8 7-12 13-9 7-2 13 4 11 10 3 6-4 11-9 9-5 5-14 1-13-4-3-1-3-4-2-6z"
      />
      <circle class="b" cx="30" cy="30" r="5.500" />
      <path class="w thin" d="M27.500 28.500a3 3 0 0 1 2.500-1.500" />
    </>
  ),
  bumperCar: (
    <>
      <path class="f s" d="M10 40c0-9 7-13 15-13h12c8 0 13 5 13 13z" />
      <rect class="s" x="6" y="39" width="48" height="10" rx="5" />
      <path class="s" d="M41 27V7" />
      <path class="w" d="M35 7h12M22 27l4-8h7" />
      <path class="b" d="M46 12l7-3-3 6 6 1-7 3z" />
    </>
  ),
  magnetBoots: (
    <>
      <path class="f s" d="M12 10h11v20a7 7 0 0 0 14 0V10h11v20a18 18 0 0 1-36 0z" />
      <path class="w" d="M12 19h11M37 19h11" />
      <path class="s thin" d="M17 52v4M30 52v5M43 52v4" />
      <path class="b" d="M12 10h11v8H12zM37 10h11v8H37z" />
    </>
  ),
  coldFusion: (
    <>
      <ellipse class="s" cx="30" cy="30" rx="24" ry="9" />
      <ellipse class="s" cx="30" cy="30" rx="24" ry="9" transform="rotate(60 30 30)" />
      <ellipse class="s" cx="30" cy="30" rx="24" ry="9" transform="rotate(120 30 30)" />
      <circle class="b" cx="30" cy="30" r="5.500" />
      <circle class="wf" cx="51" cy="26" r="2.600" />
      <circle class="wf" cx="15.500" cy="13" r="2.600" />
      <circle class="wf" cx="23" cy="51" r="2.600" />
    </>
  ),
  heatSink: (
    <>
      <path class="f s" d="M8 32h44v8a14 14 0 0 1-14 14H22A14 14 0 0 1 8 40z" />
      <path class="s" d="M4 32h52M24 32V17a8 8 0 0 1 16 0v3" />
      <path class="w" d="M40 24v3" />
      <circle class="b" cx="17" cy="25" r="3" />
      <path class="w thin" d="M15 40c0 5 3 8 7 8" />
    </>
  ),
  oneMoreLine: (
    <>
      <rect class="f s" x="19" y="16" width="22" height="39" rx="8" />
      <path class="s" d="M25 16v-6h10v6M21 10h18" />
      <path class="b" d="M30 25l7 7v5l-7-7-7 7v-5z" />
      <path class="w" d="M30 37l7 7M30 37l-7 7" />
    </>
  ),
  scanner: (
    <>
      <path class="f" d="M30 30L10 13A26 26 0 0 1 38 5z" />
      <circle class="s" cx="30" cy="30" r="24" />
      <circle class="s thin" cx="30" cy="30" r="13" />
      <path class="w" d="M30 30L20 9" />
      <circle class="b" cx="42" cy="22" r="3.200" />
      <circle class="b" cx="37" cy="44" r="2.400" />
      <circle class="b" cx="15" cy="36" r="2.400" />
    </>
  ),
  leftovers: (
    <>
      <path class="f s" d="M13 24h34l-4 30H17z" />
      <path class="s" d="M10 24l7-11h26l7 11" />
      <path class="s" d="M24 13c0-7 12-7 12 0" />
      <path class="w" d="M23 40a7 7 0 0 1 14 0zM22 45h16" />
    </>
  ),
  tipJar: (
    <>
      <path
        class="f s"
        d="M17 20h26c5 5 5 8 5 14v13a7 7 0 0 1-7 7H19a7 7 0 0 1-7-7V34c0-6 0-9 5-14z"
      />
      <path class="s" d="M15 20h30" />
      <circle class="b" cx="30" cy="10" r="5" />
      <circle class="w thin" cx="22" cy="44" r="5" />
      <circle class="w thin" cx="34" cy="45" r="5" />
      <circle class="w thin" cx="28" cy="35" r="5" />
    </>
  ),
  gourmet: (
    <>
      <path class="f s" d="M8 42a22 22 0 0 1 44 0z" />
      <path class="s" d="M5 48h50" />
      <circle class="b" cx="30" cy="15" r="4" />
      <path class="w" d="M15 38a15 15 0 0 1 9-11" />
      <path class="b" d="M49 6l1.500 5L55 12.500 50.500 14 49 19l-1.500-5L43 12.500l4.500-1.500z" />
    </>
  ),
  tailwind: (
    <>
      <path class="s" d="M6 22h30a7 7 0 1 0-7-7" />
      <path class="s" d="M6 40h36a7 7 0 1 1-7 7" />
      <path class="w" d="M12 31h26" />
      <path class="b" d="M54 31l-14 6.500v-13z" />
    </>
  ),
  haggler: (
    <>
      <path
        class="f s"
        d="M32 8h18v18L27 51a4 4 0 0 1-6 0L7 37a4 4 0 0 1 0-6z"
        transform="translate(1 0)"
      />
      <circle class="b" cx="43" cy="16" r="3.200" />
      <path class="w" d="M18 38l18-14" />
      <circle class="wf" cx="22" cy="27" r="3" />
      <circle class="wf" cx="32" cy="36" r="3" />
    </>
  ),
  whipcrack: (
    <>
      <circle class="f s" cx="12" cy="46" r="7" />
      <path class="s" d="M17 41C30 30 12 18 26 12c12-5 16 8 21 14" />
      <path class="b" d="M53 34l-10-5 8-7z" />
      <path class="w" d="M44 42l4 7M52 43l6 3M36 45l-1 8" />
    </>
  ),
  winchMotor: (
    <>
      <rect class="f s" x="8" y="16" width="26" height="28" rx="5" />
      <path class="s" d="M4 12v36M38 12v36" />
      <path class="w" d="M15 17v26M21 17v26M27 17v26" />
      <path class="s" d="M38 30h12" />
      <path class="b" d="M42 30l9-7v14z" />
    </>
  ),
  flywheel: (
    <>
      <circle class="f s" cx="30" cy="30" r="19" />
      <circle class="b" cx="30" cy="30" r="5" />
      <path class="w" d="M30 25V12M34.500 32.500l11 6.500M25.500 32.500l-11 6.500" />
      <path class="s" d="M50 12a27 27 0 0 1 7 18M10 48a27 27 0 0 1-7-18" />
      <path class="b" d="M44 6l10 3-7 7zM16 54L6 51l7-7z" />
    </>
  ),
  afterburner: (
    <>
      <circle class="f s" cx="45" cy="14" r="8" />
      <path class="s dash" d="M39 20L28 31" />
      <path class="f s" d="M17 27h13v13L20 44l-7-7z" />
      <path class="b" d="M14 38l5 5-13 12z" />
      <path class="w" d="M34 39l8-8M42 38v-7h-7" />
    </>
  ),
  chainLightning: (
    <>
      <circle class="f s" cx="12" cy="46" r="7" />
      <circle class="f s" cx="30" cy="13" r="7" />
      <circle class="f s" cx="49" cy="44" r="7" />
      <path class="w" d="M15 38l8-5-3-3 7-9M34 21l3 7 4-2 5 10" />
      <path class="b" d="M33 35l-9 10h6l-3 9 10-12h-6z" />
    </>
  ),
  ricochetPlating: (
    <>
      <path class="f" d="M4 44q26-12 52 0v12H4z" />
      <path class="s" d="M4 44q26-12 52 0" />
      <path class="s dash" d="M8 9l20 25" />
      <path class="s" d="M32 34l14-18" />
      <path class="b" d="M53 7l-2 14-10-8z" />
      <path class="w thin" d="M22 28l-5 2M30 27v-6M38 32l5 1" />
    </>
  ),
  solarSail: (
    <>
      <circle class="b" cx="8" cy="30" r="6" />
      <path class="w" d="M18 20l6-3M19 30h7M18 40l6 3" />
      <path class="f s" d="M31 7c17 8 17 38 0 46 6-15 6-31 0-46z" />
      <path class="s thin" d="M36 30h18" />
      <path class="b" d="M48 25l9 5-9 5z" />
    </>
  ),
  gravitySurfer: (
    <>
      <circle class="f s" cx="27" cy="42" r="10" />
      <circle class="s dash" cx="27" cy="42" r="17" />
      <path class="s" d="M4 24c12 6 24 4 32-3l10-8" />
      <path class="b" d="M55 6l-5 13-8-9z" />
      <path class="w thin" d="M10 15h9M18 9h8" />
    </>
  ),
  longLine: (
    <>
      <circle class="f s" cx="13" cy="47" r="7" />
      <path class="s dash" d="M13 9a38 38 0 0 1 38 38" />
      <path class="w" d="M18 42L43 17" />
      <path class="b" d="M51 9l-4 13-9-9z" />
      <path class="s thin" d="M13 28a19 19 0 0 1 19 19" />
    </>
  ),
  coldLine: (
    <>
      <circle class="f s" cx="30" cy="30" r="7" />
      <path class="s" d="M30 12a18 18 0 1 1-18 18" />
      <path class="s dash" d="M12 30A24 24 0 0 1 36 5" />
      <path class="b" d="M34 0l11 5-10 7z" />
      <path class="w thin" d="M49 42v14M43 45.500l12 7M55 45.500l-12 7" />
    </>
  ),
  cometTail: (
    <>
      <path class="f" d="M40 20L5 38l8 5-5 9 34-18z" />
      <circle class="f s" cx="42" cy="22" r="11" />
      <path class="s" d="M31 26L6 39M46 33L17 51" />
      <circle class="wf" cx="16" cy="25" r="3" />
      <circle class="wf" cx="27" cy="38" r="3" />
      <circle class="wf" cx="38" cy="49" r="3" />
      <circle class="b" cx="42" cy="22" r="4" />
    </>
  ),
  doubleDodge: (
    <>
      <path class="s" d="M8 50V36h20" />
      <path class="b" d="M26 29l11 7-11 7z" />
      <path class="s" d="M37 36V18h8" />
      <path class="b" d="M43 11l11 7-11 7z" />
      <circle class="f s" cx="20" cy="17" r="8" />
      <path class="w thin" d="M15 15l4-2M21 21l4-2" />
    </>
  ),
  wreckingBall: (
    <>
      <path class="s" d="M8 7l14 14" />
      <circle class="f s" cx="31" cy="30" r="13" />
      <path class="w" d="M24 28a8 8 0 0 1 6-6" />
      <path class="b" d="M46 38l9 2-4 8-8-3zM35 47l7 3-2 6-7-2zM49 24l6-1 1 6-6 1z" />
      <path class="s thin" d="M44 34l3 2M36 43l1 3" />
    </>
  ),
  secondHelping: (
    <>
      <path class="f s" d="M8 34h44c0 11-9 19-22 19S8 45 8 34z" />
      <path class="s" d="M4 34h52" />
      <path class="b" d="M20 11h6v6h6v6h-6v6h-6v-6h-6v-6h6z" />
      <path class="w" d="M42 12v14M35 19h14" />
    </>
  ),
  // Supplies
  repair: (
    <>
      <g transform="rotate(-38 30 30)">
        <rect class="f s" x="5" y="20" width="50" height="20" rx="10" />
        <path class="s thin" d="M21 20v20M39 20v20" />
        <path class="w" d="M30 25v10M25 30h10" />
      </g>
      <circle class="b" cx="49" cy="46" r="3" />
      <circle class="b" cx="11" cy="14" r="3" />
    </>
  ),
  refuel: (
    <>
      <path class="f s" d="M10 54V13a5 5 0 0 1 5-5h16a5 5 0 0 1 5 5v41z" />
      <path class="s" d="M6 54h34M36 32h5a4 4 0 0 1 4 4v8a4 4 0 0 0 8 0V22l-9-9" />
      <rect class="w" x="16" y="14" width="14" height="10" rx="2" />
      <path class="b" d="M23 31c4 5 6 7 6 10a6 6 0 0 1-12 0c0-3 2-5 6-10z" />
    </>
  ),
  rations: (
    <>
      <path class="f s" d="M12 26h36l-5 28H17z" />
      <path class="s" d="M12 26l6-10h24l6 10M18 16l12 10 12-10" />
      <path class="s" d="M20 14c2-10 18-10 20 0" />
      <path class="b" d="M22 42a8 7 0 0 1 16 0z" />
      <path class="w" d="M21 46h18" />
    </>
  ),
  tip: (
    <>
      <ellipse class="f s" cx="26" cy="44" rx="17" ry="7" />
      <path class="s" d="M9 36v8M43 36v8" />
      <ellipse class="f s" cx="26" cy="36" rx="17" ry="7" />
      <path
        class="b"
        fill-rule="evenodd"
        d="M36 6l9 5v11l-9 5-9-5V11zM36 12.500a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"
      />
      <path class="w thin" d="M16 35c3-2 6-3 9-3" />
    </>
  ),
};

export const hasIcon = (id: string): boolean => id in ICONS;

export function CardIcon({ id }: { id: string }) {
  return (
    <svg class="offer-icon" viewBox="0 0 60 60" aria-hidden="true" focusable="false">
      {ICONS[id]}
    </svg>
  );
}

const ACCENTS: Record<string, string> = {
  anchor: 'anchor',
  coolant: 'anchor',
  efficiency: 'fuel',
  tank: 'fuel',
  plating: 'hull',
  heatShield: 'hazard',
  heatSink: 'hazard',
  pantry: 'snacks',
  hydroponics: 'snacks',
  injector: 'hazard',
  oneMoreLine: 'boost',
  secondBreakfast: 'snacks',
  leftovers: 'snacks',
  gourmet: 'snacks',
  coldFusion: 'fuel',
  tipJar: 'scrap',
  haggler: 'scrap',
  repair: 'hull',
  refuel: 'fuel',
  rations: 'snacks',
  tip: 'scrap',
};

/** Cards about one resource wear its colour. The rest wear the diner's lavender neon. */
export const accentOf = (id: string): string =>
  id in ACCENTS ? `var(--c-${ACCENTS[id]})` : 'var(--neon)';
