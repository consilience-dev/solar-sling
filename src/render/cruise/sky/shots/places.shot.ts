import type { PaletteId } from '@/contracts';
import type { ShotDef } from '../../../shots/types';
import type { PlaceKind } from '../place';
import { createCruiseSky } from '../sky';
import { backdrop, drawPanels } from './scene';

const LOOKS: Record<PlaceKind, ReadonlyArray<readonly [PaletteId, PaletteId]>> = {
  nebula: [
    ['indigo', 'teal'],
    ['crimson', 'rose'],
    ['violet', 'indigo'],
  ],
  open: [
    ['indigo', 'teal'],
    ['violet', 'indigo'],
    ['abyss', 'amber'],
  ],
  plane: [
    ['indigo', 'teal'],
    ['abyss', 'amber'],
    ['violet', 'indigo'],
  ],
  cluster: [
    ['indigo', 'teal'],
    ['abyss', 'amber'],
    ['violet', 'indigo'],
  ],
  halo: [
    ['indigo', 'teal'],
    ['violet', 'indigo'],
    ['teal', 'violet'],
  ],
  bulge: [
    ['abyss', 'amber'],
    ['indigo', 'teal'],
    ['crimson', 'rose'],
  ],
  darkCloud: [
    ['indigo', 'teal'],
    ['crimson', 'rose'],
    ['emerald', 'teal'],
  ],
  remnant: [
    ['teal', 'violet'],
    ['violet', 'indigo'],
    ['crimson', 'rose'],
  ],
};
const RADIUS: Partial<Record<PlaceKind, number>> = { bulge: 5000, open: 24_000, halo: 26_000 };

/** Three seeds of one kind of place, just above rest, as a leg begins. */
const shots = (Object.keys(LOOKS) as PlaceKind[]).map(
  (kind): ShotDef => ({
    id: `sky-place-${kind.toLowerCase()}`,
    width: 1920,
    height: 480,
    expect: { minLuma: 0.01, maxLuma: 0.6 },
    setup(shot) {
      const panels = LOOKS[kind].map(([palette, accent], i) => {
        const radius = RADIUS[kind] ?? 18_000;
        const density = kind === 'bulge' ? 0.7 : 0.3;
        const leg = backdrop(
          'localArm',
          'localArm',
          [radius, radius],
          [palette, palette],
          density,
          60 + i,
        );
        const place = { kind, seed: 4000 + 131 * i, palette, accent };
        const sky = createCruiseSky(leg, shot.ctx, place);
        sky.bakeNow('start');
        return { sky, leg, beta: 0.1 };
      });
      drawPanels(shot, panels);
    },
  }),
);

/** Leaving one place and arriving at another: the sky of the first fades into that of the second. */
const crossing: ShotDef = {
  id: 'sky-place-crossing',
  width: 1920,
  height: 480,
  expect: { minLuma: 0.01, maxLuma: 0.6 },
  setup(shot) {
    const leg = backdrop('localArm', 'localArm', [26_000, 24_000], ['indigo', 'crimson'], 0.3, 60);
    const sky = createCruiseSky(leg, shot.ctx, {
      kind: 'halo',
      seed: 4000,
      palette: 'indigo',
      accent: 'teal',
    });
    sky.headFor({ kind: 'darkCloud', seed: 4131, palette: 'crimson', accent: 'rose' });
    sky.bakeNow('all');
    drawPanels(
      shot,
      [0, 0.5, 1].map((progress) => ({ sky, leg, progress, beta: 0.2 })),
    );
  },
};

export default [...shots, crossing];
