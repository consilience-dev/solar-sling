import {
  CircleGeometry,
  DataUtils,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  Scene,
  Vector3,
} from 'three';
import type { BackdropSpec, PaletteId } from '@/contracts';
import type { ShotContext, ShotDef } from '../../shots/types';
import { createBackdrop } from './backdrop';
import { createBake } from './bake';
import { skySubject } from './compose';
import type { PlaceKind, SkySpec } from './place-types';

const VIEW_HEIGHT = 600;
const EXPECT = { minLuma: 0.03, maxLuma: 0.45, minCoverage: 0.97, maxClipped: 0.02 };
/**
 * The sky around Sagittarius A*, and the check that it stays dark: of the half of the painting that
 * lies away from the core glow, at most `maxShare` may be fire-coloured (red above `redOverBlue`
 * times blue). Its own hot clouds are; open sky is not.
 */
const SGRA = {
  spec: {
    palette: 'abyss',
    accent: 'violet',
    seed: 21,
    nebulaDensity: 0.6,
    starDensity: 0.95,
    features: ['coreGlow'],
  } satisfies BackdropSpec,
  size: 64,
  redOverBlue: 2,
  maxShare: 0.16,
};

function show(
  shot: ShotContext,
  spec: SkySpec,
  view: { x?: number; y?: number; height?: number } = {},
  decorate?: (scene: Scene) => void,
): void {
  const { x = 0, y = 0, height = VIEW_HEIGHT } = view;
  const aspect = shot.width / shot.height;
  const camera = new OrthographicCamera(
    (-height * aspect) / 2,
    (height * aspect) / 2,
    height / 2,
    -height / 2,
    1,
    2000,
  );
  camera.position.set(x, y, 1000);
  const scene = new Scene();
  const backdrop = createBackdrop(spec, shot.ctx);
  scene.add(backdrop.object);
  decorate?.(scene);
  backdrop.update(new Vector3(x, y, 1000), height, 0);
  shot.present(scene, camera);
}

/** Each palette with its region's accent (art bible §3); teal has no region of its own. */
const PALETTES: Array<[PaletteId, Omit<BackdropSpec, 'palette'>]> = [
  ['indigo', { accent: 'teal', seed: 11, nebulaDensity: 0.55, starDensity: 0.3, features: [] }],
  ['crimson', { accent: 'rose', seed: 22, nebulaDensity: 0.65, starDensity: 0.35, features: [] }],
  ['emerald', { accent: 'teal', seed: 33, nebulaDensity: 0.6, starDensity: 0.4, features: [] }],
  ['violet', { accent: 'indigo', seed: 44, nebulaDensity: 0.65, starDensity: 0.45, features: [] }],
  ['amber', { accent: 'crimson', seed: 55, nebulaDensity: 0.55, starDensity: 0.65, features: [] }],
  ['rose', { accent: 'amber', seed: 66, nebulaDensity: 0.7, starDensity: 0.7, features: [] }],
  ['teal', { accent: 'violet', seed: 77, nebulaDensity: 0.6, starDensity: 0.4, features: [] }],
  ['abyss', { accent: 'violet', seed: 88, nebulaDensity: 0.6, starDensity: 0.85, features: [] }],
];

const LAYERING: BackdropSpec = {
  palette: 'violet',
  accent: 'teal',
  seed: 101,
  nebulaDensity: 0.6,
  starDensity: 0.4,
  features: ['distantCluster'],
};

/** One sky per kind of place, in palettes that suit it. */
const KINDS: Array<[Exclude<PlaceKind, 'nebula'>, PaletteId, PaletteId, number]> = [
  ['open', 'indigo', 'teal', 1054],
  ['cluster', 'abyss', 'amber', 1054],
  ['halo', 'violet', 'indigo', 1285],
  ['remnant', 'emerald', 'teal', 1131],
  ['plane', 'abyss', 'amber', 1054],
  ['darkCloud', 'crimson', 'rose', 977],
  ['bulge', 'violet', 'indigo', 1285],
];

const place = (kind: PlaceKind, palette: PaletteId, accent: PaletteId, seed: number): SkySpec => ({
  kind,
  palette,
  accent,
  seed,
  nebulaDensity: 0.6,
  starDensity: 0.5,
  features: [],
});

/** Saucer-sized marks (24 px and 12 px), to check that they still pop. */
function marks(scene: Scene, spots: ReadonlyArray<readonly [number, number, number]>): void {
  for (const [x, y, r] of spots) {
    const mark = new Mesh(new CircleGeometry(r, 32), new MeshBasicMaterial({ color: '#c9d3e0' }));
    mark.position.set(x, y, 0);
    scene.add(mark);
  }
}

/** The marks right on the brightest part of a kind's subject. */
const underShip = (
  kind: PlaceKind,
  palette: PaletteId,
  accent: PaletteId,
  seed: number,
): ShotDef => ({
  id: `backdrop-kind-${kind}-ship`,
  expect: EXPECT,
  setup: (shot) =>
    show(shot, place(kind, palette, accent, seed), {}, (scene) => {
      const at = skySubject(kind, seed)!;
      const x = at.x * VIEW_HEIGHT;
      const y = at.y * VIEW_HEIGHT;
      marks(scene, [
        [x, y, 10],
        [x + 60, y + 30, 5],
        [x - 90, y - 40, 10],
        [-x, -y, 10],
      ]);
    }),
});

const single = (id: string, spec: SkySpec): ShotDef => ({
  id,
  expect: EXPECT,
  setup: (shot) => show(shot, spec),
});

const shots: ShotDef[] = [
  ...PALETTES.map(([palette, rest]) => single(`backdrop-${palette}`, { palette, ...rest })),
  ...KINDS.map(([kind, palette, accent, seed]) =>
    single(`backdrop-kind-${kind}`, place(kind, palette, accent, seed)),
  ),
  underShip('cluster', 'crimson', 'rose', 977),
  underShip('halo', 'crimson', 'rose', 977),
  underShip('bulge', 'crimson', 'rose', 977),
  single('backdrop-features', {
    palette: 'indigo',
    accent: 'rose',
    seed: 7,
    nebulaDensity: 0.5,
    starDensity: 0.5,
    features: ['dustLane', 'galaxyBand', 'coreGlow'],
  }),
  single('backdrop-galaxy', {
    palette: 'indigo',
    accent: 'violet',
    seed: 5,
    nebulaDensity: 0.5,
    starDensity: 0.4,
    features: ['distantCluster'],
  }),
  single('backdrop-remnant', {
    palette: 'teal',
    accent: 'crimson',
    seed: 9,
    nebulaDensity: 0.35,
    starDensity: 0.4,
    features: ['remnantWisps'],
  }),
  single('backdrop-dense-core', {
    palette: 'abyss',
    accent: 'amber',
    seed: 3,
    nebulaDensity: 0.5,
    starDensity: 1,
    features: ['coreGlow'],
  }),
  {
    // Fails when the red tail of the core glow washes over the whole sky: the abyss must stay indigo.
    id: 'backdrop-sgra',
    expect: EXPECT,
    setup(shot) {
      const bake = createBake(SGRA.spec, shot.ctx);
      bake.paint();
      const texels = bake.sample(SGRA.size);
      bake.dispose();
      // Rows run from the bottom of the painting up, and the glow sits at the top.
      const count = (SGRA.size * SGRA.size) / 2;
      let warm = 0;
      for (let i = 0; i < count; i++) {
        const red = DataUtils.fromHalfFloat(texels[4 * i]!);
        const blue = DataUtils.fromHalfFloat(texels[4 * i + 2]!);
        if (red > SGRA.redOverBlue * blue) warm++;
      }
      const share = warm / count;
      if (share > SGRA.maxShare)
        throw new Error(
          `fire tones cover ${(100 * share).toFixed(1)}% of the sky away from the core glow`,
        );
      show(shot, SGRA.spec);
    },
  },
  single('backdrop-sparse', {
    palette: 'indigo',
    accent: 'teal',
    seed: 14,
    nebulaDensity: 0.15,
    starDensity: 0.3,
    features: [],
  }),
  { id: 'backdrop-parallax-a', expect: EXPECT, setup: (shot) => show(shot, LAYERING) },
  {
    id: 'backdrop-parallax-b',
    expect: EXPECT,
    setup: (shot) => show(shot, LAYERING, { x: 300 }),
  },
  {
    // The brightest sky with saucer-sized marks (24 px and 12 px): they must still pop (squint test).
    id: 'backdrop-bright-ship',
    expect: EXPECT,
    setup: (shot) =>
      show(
        shot,
        {
          palette: 'amber',
          accent: 'crimson',
          seed: 55,
          nebulaDensity: 0.65,
          starDensity: 0.8,
          features: ['coreGlow'],
        },
        {},
        (scene) => {
          marks(scene, [
            [-250, 40, 10],
            [60, 10, 10],
            [60, 150, 10],
            [-120, 90, 5],
            [250, -40, 5],
          ]);
        },
      ),
  },
  {
    id: 'backdrop-low-tier',
    expect: EXPECT,
    setup: (shot) =>
      show(
        { ...shot, ctx: { ...shot.ctx, quality: { ...shot.ctx.quality, tier: 'low' } } },
        LAYERING,
      ),
  },
  {
    // Farthest camera, widest zoom: the edge of the painting must stay out of view.
    id: 'backdrop-far-corner',
    expect: EXPECT,
    setup: (shot) => show(shot, LAYERING, { x: 566, y: 566, height: 1700 }),
  },
  {
    id: 'backdrop-with-planets',
    expect: EXPECT,
    setup: (shot) =>
      show(shot, { ...LAYERING, seed: 12, palette: 'crimson', accent: 'rose' }, {}, (scene) => {
        const discs = [
          { x: -190, y: 40, r: 62, color: '#3fa7d6' },
          { x: 240, y: -90, r: 34, color: '#e8a04a' },
        ];
        for (const d of discs) {
          const disc = new Mesh(
            new CircleGeometry(d.r, 64),
            new MeshBasicMaterial({ color: d.color }),
          );
          disc.position.set(d.x, d.y, 0);
          scene.add(disc);
        }
      }),
  },
  {
    // Fails when painting the same spec twice gives different pixels, or another seed the same ones.
    id: 'backdrop-deterministic',
    expect: EXPECT,
    setup(shot) {
      const hash = (seed: number) => {
        const bake = createBake({ ...LAYERING, seed }, shot.ctx);
        bake.paint();
        let h = 0x811c9dc5;
        for (const v of bake.sample(64)) h = Math.imul(h ^ v, 0x01000193) >>> 0;
        bake.dispose();
        return h;
      };
      const first = hash(1);
      const programs = new Set(shot.ctx.renderer.info.programs);
      if (hash(1) !== first) throw new Error('the same spec painted two different pictures');
      if (hash(2) === first) throw new Error('two seeds painted the same picture');
      // three.js drops a program with its last material, so a recompile would show up as a new object.
      if (shot.ctx.renderer.info.programs?.some((p) => !programs.has(p))) {
        throw new Error('the second backdrop compiled the bake shaders again');
      }
      show(shot, { ...LAYERING, seed: 1 });
    },
  },
];
export default shots;
