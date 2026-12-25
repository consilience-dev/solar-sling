import { Vector3 } from 'three';
import { bodies } from '@/sim';
import { defaultQuality } from '../../core/quality';
import type { ShotDef } from '../../shots/types';
import { exhibit } from '../exhibits';
import { openStage } from '../stage';

type Vec = [number, number, number];

/** From a place that is so many sizes of the thing away, looking at its middle or at `to`. */
const shot = (name: string, id: string, from: Vec, to: Vec = [0, 0, 0], time = 20) =>
  ({
    id: `celestial-${name}`,
    expect: { minLuma: 0.01, maxLuma: 0.85, minCoverage: 0.3, maxClipped: 0.3 },
    async setup(s) {
      const { game, stage } = await openStage(s.canvas, defaultQuality('high'), s.renderer);
      game.resize(s.width, s.height, 1);
      const { system, size } = exhibit(id);
      await stage.setSystem(system());
      const position = new Vector3(...from).multiplyScalar(size);
      const nose = new Vector3(...to).multiplyScalar(size).sub(position).normalize();
      const frame = { alpha: 1, dt: 0, time };
      do stage.show({ position, nose, up: new Vector3(0, 1, 0), speed: 150 }, frame);
      while (!stage.isReady);
      game.render(frame);
    },
  }) satisfies ShotDef;

/** How far from its skin a body has to look right, as a ship sees it in flight, cu. */
const DISTANCES = { far: 2000, near: 300 };
/** From near it looks past the middle, so that the edge of the body is in the picture too. */
const ASIDE = 0.55;

/** One body from afar and one from close by. The horizon of a black hole is its skin. */
const fromBoth = (id: bodies.CatalogueId) =>
  (['far', 'near'] as const).map((which) => {
    const { system, size } = exhibit(id);
    const { scale } = system();
    const radius = bodies.CATALOGUE[id].body.radius / scale.km;
    const from = (radius + DISTANCES[which]) / size;
    const aside = which === 'near' ? (ASIDE * radius) / size : 0;
    return shot(`${id}-${which}`, id, [0, 0.15 * from, 0.99 * from], [aside, aside, 0]);
  });

export default [
  ...(Object.keys(bodies.CATALOGUE) as bodies.CatalogueId[]).flatMap(fromBoth),
  shot('red-giant', 'red-giant', [-0.5, 0.35, 2.4]),
  shot('red-giant-low', 'red-giant', [0, 1.12, 0.1], [0, 1.02, -0.7]),
  shot('yellow-star', 'yellow-star', [-0.5, 0.35, 2.4]),
  shot('blue-giant', 'blue-giant', [-0.5, 0.35, 2.6]),
  shot('stripped-star', 'stripped-star', [-0.6, 0.5, 4]),
  shot('brown-dwarf', 'brown-dwarf', [-0.5, 0.3, 2.2]),
  shot('white-dwarf', 'white-dwarf', [-1, 0.6, 5]),
  shot('pulsar', 'pulsar', [-0.8, 0.8, 4]),
  shot('quiet-black-hole', 'quiet-black-hole', [-0.3, 0.2, 2.6]),
  shot('feeding-black-hole', 'feeding-black-hole', [-0.6, 0.45, 1.6]),
  shot('black-hole-pair', 'black-hole-pair', [0, 0.65, 1.6]),
  shot('black-hole-pair-side', 'black-hole-pair', [0.5, 0.2, 1.1]),
  shot('black-hole-pair-above', 'black-hole-pair', [0.9, 1.5, 0.9]),
  shot('white-dwarf-pair', 'white-dwarf-pair', [0.1, 0.4, 1.2], [0.1, 0, 0]),
  shot('touching-stars', 'touching-stars', [0.2, 0.75, 1.5], [0.2, 0, 0]),
  shot('red-giant-and-dwarf', 'red-giant-and-dwarf', [0.4, 0.5, 1.4], [0.2, 0, 0]),
  shot('shared-skin', 'shared-skin', [0.3, 0.5, 1.4]),
  // The rest of the catalogue, so that the inventory of assets has a picture of each.
  shot('red-dwarf', 'red-dwarf', [-0.5, 0.35, 2.4]),
  shot('white-star', 'white-star', [-0.5, 0.35, 2.4]),
  shot('red-supergiant', 'red-supergiant', [-0.5, 0.35, 2.4]),
  shot('magnetar', 'magnetar', [-0.8, 0.8, 4]),
  shot('galactic-centre', 'galactic-centre', [-0.6, 0.45, 1.6]),
  shot('gas-giant', 'gas-giant', [-0.5, 0.35, 2.4]),
  shot('ocean-world', 'ocean-world', [-0.5, 0.35, 2.4]),
  shot('bare-moon', 'bare-moon', [-0.5, 0.35, 2.4]),
];
