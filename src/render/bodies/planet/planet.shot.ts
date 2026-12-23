import { Color } from 'three';
import type { ShotDef } from '../../core/types';
import { PLANET_PRESETS } from './presets';
import { heroCamera, mapCamera, planetShot, sun, sunFrom } from './stage';
import { PLANET_CLASSES } from './view';

const pal = (name: (typeof PLANET_CLASSES)[number], i: number) => PLANET_PRESETS[name].palettes[i]!;
const RINGS_GOLD = { inner: 1.38, outer: 2.3, tint: '#ffd9a8' };

const shots: ShotDef[] = [
  planetShot('planet-classes', (shot) => ({
    camera: mapCamera(shot, 10),
    modeBlend: 1,
    lights: [sunFrom(-1, 0.8, 0.95)],
    planets: PLANET_CLASSES.map((name, i) => ({
      class: name,
      palette: pal(name, 0),
      seed: 11 + i,
      at: [-6.3 + 4.2 * (i % 4), i < 4 ? 2.4 : -2.4, 0] as const,
      radius: 1.75,
      look: { cityLights: name === 'terran' },
    })),
  })),
  planetShot('planet-gas-rings', (shot) => ({
    camera: heroCamera(shot, [0, 0, 30], [0, 0, 0]),
    modeBlend: 1,
    lights: [sunFrom(-1, 0.8, 0.8)],
    planets: [
      {
        class: 'gasGiant',
        palette: pal('gasGiant', 0),
        seed: 5,
        at: [-1, -0.3, 0],
        radius: 4.6,
        look: { rings: RINGS_GOLD, axisTilt: 1.33 },
      },
      {
        class: 'ice',
        palette: pal('ice', 1),
        seed: 9,
        at: [11, 5.2, -4],
        radius: 1.1,
        kind: 'moon',
      },
    ],
  })),
  planetShot('planet-terminator', (shot) => ({
    camera: heroCamera(shot, [0, 0, 30], [0, 0, 0]),
    modeBlend: 1,
    lights: [sunFrom(-1, 0.12, 0.02)],
    planets: [
      {
        class: 'ocean',
        palette: pal('ocean', 0),
        seed: 21,
        at: [-6.2, 0, 0],
        radius: 5,
        look: { axisTilt: 1.0 },
      },
      {
        class: 'terran',
        palette: pal('terran', 0),
        seed: 33,
        at: [6.2, 0, 0],
        radius: 5,
        look: { cityLights: true, axisTilt: 1.0 },
      },
    ],
  })),
  planetShot('planet-two-suns', (shot) => ({
    camera: heroCamera(shot, [0, 0, 30], [0, 0, 0]),
    modeBlend: 1,
    lights: [
      sun([-60, 25, 25], new Color(1, 0.36, 0.16)),
      sun([60, -20, 30], new Color(0.45, 0.62, 1), 0.8),
    ],
    planets: [
      { class: 'rocky', palette: pal('rocky', 1), seed: 41, at: [-6.4, 0, 0], radius: 4.4 },
      {
        class: 'iceGiant',
        palette: pal('iceGiant', 0),
        seed: 43,
        at: [5.4, 0, 0],
        radius: 3.6,
        look: { rings: { inner: 1.4, outer: 2.0, tint: '#e8e4ff' }, axisTilt: 1.1 },
      },
    ],
  })),
  // Flying toward the planets. The pair at the bottom sits just under and just over the small-disc
  // switch on screen, so both must look about the same size.
  ...[0.3, 0.6, 0.9].map((beta) =>
    planetShot(`planet-moving-0${beta * 10}`, (shot) => {
      const doppler = Math.sqrt((1 + beta) / (1 - beta));
      const camera = heroCamera(shot, [0, 0, 30], [0, 0, 0]);
      const pxPerUnit = (camera.projectionMatrix.elements[5]! * shot.height) / 2 / 30;
      return {
        camera,
        beta,
        modeBlend: 1,
        lights: [sunFrom(-1, 0.8, 0.95)],
        planets: [
          ...PLANET_CLASSES.map((name, i) => ({
            class: name,
            palette: pal(name, 0),
            seed: 11 + i,
            at: [-11.4 + 7.6 * (i % 4), i < 4 ? 5.2 : -2.4, 0] as const,
            radius: 3.1,
            look: name === 'gasGiant' ? { rings: { ...RINGS_GOLD, outer: 1.9 } } : {},
          })),
          ...[18, 22].map((px, i) => ({
            class: 'desert' as const,
            palette: pal('desert', 0),
            seed: 91,
            at: [-2 + 4 * i, -8, 0] as const,
            radius: (px * doppler) / 2 / pxPerUnit,
          })),
        ],
      };
    }),
  ),
  planetShot('planet-topdown', (shot) => ({
    // 60 su of visible height; the star sits just off screen to the left, in the orbital plane.
    camera: mapCamera(shot, 60),
    modeBlend: 0,
    lights: [sun([-70, 0, 0])],
    planets: [
      { class: 'lava', palette: pal('lava', 0), seed: 51, at: [-42, 14, 0], radius: 3 },
      { class: 'terran', palette: pal('terran', 1), seed: 53, at: [-27, -13, 0], radius: 4 },
      {
        class: 'gasGiant',
        palette: pal('gasGiant', 5),
        seed: 55,
        at: [-6, 11, 0],
        radius: 8,
        look: { rings: { inner: 1.35, outer: 2.0, tint: '#ffd9a8' } },
      },
      { class: 'rocky', palette: pal('rocky', 0), seed: 57, at: [6, -17, 0], radius: 2 },
      { class: 'iceGiant', palette: pal('iceGiant', 3), seed: 59, at: [23, -11, 0], radius: 6.5 },
      { class: 'desert', palette: pal('desert', 0), seed: 61, at: [35, 16, 0], radius: 4.5 },
    ],
  })),
  planetShot('planet-small', (shot) => ({
    // One pixel per world unit at full size: columns are 9, 14, 19, 21, 30 and 48 px across.
    camera: mapCamera(shot, 720),
    modeBlend: 0,
    lights: [sunFrom(-1, 0.4, 0.2)],
    planets: PLANET_CLASSES.flatMap((name, row) =>
      [9, 14, 19, 24, 32, 48].map((diameter, col) => ({
        class: name,
        palette: pal(name, 0),
        seed: 71 + row,
        at: [-400 + 160 * col, 300 - 85 * row, 0] as const,
        radius: diameter / 2,
        look: row === 6 ? { rings: RINGS_GOLD } : {},
      })),
    ),
  })),
];
export default shots;
