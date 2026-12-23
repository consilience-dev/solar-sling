import {
  type BufferGeometry,
  type Camera,
  CircleGeometry,
  type Color,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PerspectiveCamera,
  RingGeometry,
  Scene,
  Vector3,
} from 'three';
import type { NeutronStarVisual, PaletteId } from '@/contracts';
import { toOverlay } from '../../core/overlay';
import { GAME_COLORS, PALETTES } from '../../core/palettes';
import type { ShotContext, ShotDef } from '../../core/types';
import { installRelativityLUTs, setRelativity } from '../../relativity/uniforms';
import { SAMPLE_VISUALS, sampleBody } from '../../shots/debugSpecs';
import { backgroundPlate } from '../../shots/plate';
import { createBodyView } from '../registry';
import { burstStart } from './burst';
import sky from './glsl/shot-sky.glsl?raw';
import { createNeutronStarView } from './index';

const PLAIN: NeutronStarVisual = {
  type: 'neutronStar',
  beams: false,
  beamHalfAngle: 0.13,
  magnetar: false,
  seed: 21,
};
const PULSAR: NeutronStarVisual = { ...PLAIN, beams: true, seed: 4 };
const MAGNETAR: NeutronStarVisual = { ...PLAIN, magnetar: true, seed: 9 };

interface Placed {
  visual: NeutronStarVisual;
  at?: [number, number, number];
  radius?: number;
  spin?: number;
}
interface Setup {
  camera: Camera;
  palette: PaletteId;
  stars: readonly Placed[];
  time: number;
  modeBlend: number;
  dress?(scene: Scene, camera: Camera): void;
}

const topDown = (shot: ShotContext, viewHeight: number): OrthographicCamera => {
  const h = viewHeight / 2;
  const w = (h * shot.width) / shot.height;
  const camera = new OrthographicCamera(-w, w, h, -h, 1, 1000);
  camera.position.z = 300;
  camera.updateMatrixWorld();
  return camera;
};
const chase = (shot: ShotContext, distance: number, fov = 60): PerspectiveCamera => {
  const camera = new PerspectiveCamera(fov, shot.width / shot.height, 0.1, 4000);
  camera.position.z = distance;
  camera.updateMatrixWorld();
  return camera;
};

function draw(shot: ShotContext, setup: Setup): void {
  const { ctx, width, height } = shot;
  const { camera, palette, stars, time, modeBlend } = setup;
  if (!ctx.shared.uBlackbodyLUT.value) installRelativityLUTs(ctx.shared);
  const scene = new Scene();
  scene.add(
    backgroundPlate(ctx, sky, {
      uStops: { value: PALETTES[palette] },
      uAspect: { value: width / height },
    }),
  );
  stars.forEach(({ visual, at = [0, 0, 0], radius = 2, spin }, id) => {
    const view = createNeutronStarView(sampleBody(id, visual, { radius }), visual, ctx);
    view.object.position.set(...at);
    scene.add(view.object);
    if (spin !== undefined) view.setSpin(spin);
    view.update({ time, dt: 0, lights: [], camera, modeBlend }, radius);
  });
  setup.dress?.(scene, camera);
  shot.present(scene, camera);
}

const expect = { minLuma: 0.015, maxLuma: 0.5, minCoverage: 0.8, maxClipped: 0.08 };

const flight = (id: string, beta: number, rear: boolean): ShotDef => ({
  id,
  expect: { ...expect, maxLuma: 0.7, maxClipped: 0.3 },
  setup(shot) {
    installRelativityLUTs(shot.ctx.shared);
    const camera = chase(shot, 0, 75);
    if (rear) camera.rotation.y = Math.PI;
    camera.updateMatrixWorld();
    setRelativity(shot.ctx.shared, { x: 0, y: 0, z: -beta }, camera.position, false);
    draw(shot, {
      camera,
      palette: 'violet',
      time: 3,
      modeBlend: 1,
      stars: [
        { visual: PULSAR, at: rear ? [-7, 1, 90] : [36, 10, -60], radius: rear ? 3 : 7, spin: 0.8 },
      ],
    });
  },
});

const shots: ShotDef[] = [
  {
    // 150 su of height, as in play, with the pulsar's 44 su anchor ring and two placeholder planets.
    id: 'ns-topdown',
    expect,
    setup: (shot) =>
      draw(shot, {
        camera: topDown(shot, 150),
        palette: 'emerald',
        time: 5,
        modeBlend: 0,
        stars: [{ visual: PULSAR, spin: 0.6 }],
        dress(scene, camera) {
          const ring = new Mesh(new RingGeometry(43.8, 44.1, 160), new MeshBasicMaterial());
          ring.material.color.copy(GAME_COLORS.anchor);
          scene.add(toOverlay(ring));
          const light = {
            position: new Vector3(),
            color: PALETTES.teal[3]!,
            intensity: 1.4,
            radius: 2,
          };
          for (const [id, x, y, r] of [
            [1, -74, 38, 5],
            [2, 62, -34, 3.5],
          ] as const) {
            const planet = createBodyView(sampleBody(id, SAMPLE_VISUALS[1]!), shot.ctx);
            planet.object.position.set(x, y, 0);
            planet.update({ time: 0, dt: 0, lights: [light], camera, modeBlend: 0 }, r);
            scene.add(planet.object);
          }
        },
      }),
  },
  {
    id: 'ns-topdown-close',
    expect,
    setup: (shot) =>
      draw(shot, {
        camera: topDown(shot, 36),
        palette: 'emerald',
        time: 5,
        modeBlend: 0,
        stars: [{ visual: PULSAR, spin: 0.6 }],
      }),
  },
  {
    id: 'ns-beams-3d',
    expect,
    setup: (shot) =>
      draw(shot, {
        camera: chase(shot, 62),
        palette: 'violet',
        time: 5,
        modeBlend: 1,
        stars: [{ visual: PULSAR, spin: 0.5 }],
      }),
  },
  {
    // As the flight courses place it: 38 cu across the radius, with its flyby ring at 92 cu and pickups
    // between the two. The ring and the pickups must stay readable.
    id: 'ns-flight-rogue',
    expect,
    setup: (shot) =>
      draw(shot, {
        camera: chase(shot, 330, 75),
        palette: 'amber',
        time: 5,
        modeBlend: 1,
        stars: [{ visual: PULSAR, radius: 38, spin: 0.5 }],
        dress(scene) {
          const mark = (geometry: BufferGeometry, color: Color, x: number, y: number) => {
            const mesh = new Mesh(geometry, new MeshBasicMaterial());
            mesh.material.color.copy(color);
            mesh.position.set(x, y, 0);
            scene.add(toOverlay(mesh));
          };
          mark(new RingGeometry(91.2, 92.8, 160), GAME_COLORS.gain, 0, 0);
          for (const [i, color] of [
            GAME_COLORS.fuel,
            GAME_COLORS.snacks,
            GAME_COLORS.scrap,
            GAME_COLORS.exotic,
          ].entries()) {
            const angle = 0.9 + (i * Math.PI) / 2;
            const at = 66 + 4 * i;
            mark(new CircleGeometry(5, 24), color, at * Math.cos(angle), at * Math.sin(angle));
          }
        },
      }),
  },
  {
    // A beam sweeping almost straight at the camera: a dazzling flash with no hard edges.
    id: 'ns-beam-toward',
    expect: { ...expect, maxLuma: 0.8, maxClipped: 0.5 },
    setup: (shot) =>
      draw(shot, {
        camera: chase(shot, 62),
        palette: 'violet',
        time: 5,
        modeBlend: 1,
        stars: [{ visual: PULSAR, spin: -1.75 }],
      }),
  },
  {
    id: 'ns-magnetar',
    expect,
    setup: (shot) =>
      draw(shot, {
        camera: chase(shot, 30),
        palette: 'rose',
        time: burstStart(MAGNETAR.seed, 2) - 0.6,
        modeBlend: 1,
        stars: [{ visual: MAGNETAR, spin: 0.9 }],
      }),
  },
  {
    id: 'ns-magnetar-burst',
    expect: { ...expect, maxClipped: 0.2 },
    setup: (shot) =>
      draw(shot, {
        camera: chase(shot, 30),
        palette: 'rose',
        time: burstStart(MAGNETAR.seed, 2) + 0.22,
        modeBlend: 1,
        stars: [{ visual: MAGNETAR, spin: 0.9 }],
      }),
  },
  {
    // Diameters 3 (drawn as 6), 6, 10, 14 and 20 px: pulsars above, magnetars below.
    id: 'ns-small',
    expect,
    setup: (shot) => {
      const view = 150;
      const suPerPx = view / shot.height;
      draw(shot, {
        camera: topDown(shot, view),
        palette: 'indigo',
        time: 5,
        modeBlend: 0,
        stars: [3, 6, 10, 14, 20].flatMap((px, i) =>
          [PULSAR, MAGNETAR].map((visual, row) => ({
            visual,
            at: [-104 + i * 52, row ? -34 : 34, 0] as [number, number, number],
            radius: (px * suPerPx) / 2,
            spin: 0.6 + i,
          })),
        ),
      });
    },
  },
  {
    id: 'ns-lineup',
    expect,
    setup: (shot) =>
      draw(shot, {
        camera: topDown(shot, 50),
        palette: 'crimson',
        time: 5,
        modeBlend: 0,
        stars: [
          { visual: PLAIN, at: [-29, 0, 0], spin: 1.2 },
          { visual: PULSAR, at: [0, 0, 0], spin: 1.2 },
          { visual: MAGNETAR, at: [29, 0, 0], spin: 1.2 },
        ],
      }),
  },
  flight('ns-relativity-ahead', 0.9, false),
  flight('ns-relativity-rear', 0.9, true),
];
export default shots;
