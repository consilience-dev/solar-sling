import {
  GLSL3,
  Mesh,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
} from 'three';
import type { BodySpec, StarVisual } from '@/contracts';
import type { ShotContext, ShotDef } from '../../core/types';
import { makeBlackbodyLUT } from '../../luts/blackbody';
import skyFrag from './previewSky.frag.glsl?raw';
import { createStarView } from './starView';

type Look = Omit<StarVisual, 'type'>;

const STARS = {
  sunlike: { tempK: 5800, lumClass: 'dwarf', activity: 0.45, coronaScale: 1.9, seed: 11 },
  redDwarf: { tempK: 3200, lumClass: 'dwarf', activity: 0.95, coronaScale: 1.8, seed: 23 },
  blueGiant: { tempK: 25000, lumClass: 'giant', activity: 0.3, coronaScale: 2.2, seed: 5 },
  redGiant: { tempK: 3800, lumClass: 'giant', activity: 0.6, coronaScale: 1.6, seed: 46 },
  supergiant: { tempK: 3500, lumClass: 'supergiant', activity: 0.8, coronaScale: 1.7, seed: 19 },
  whiteDwarf: { tempK: 18000, lumClass: 'whiteDwarf', activity: 0.1, coronaScale: 2.4, seed: 8 },
  brownDwarf: { tempK: 2400, lumClass: 'brownDwarf', activity: 0.4, coronaScale: 1.2, seed: 77 },
  wolfRayet: { tempK: 45000, lumClass: 'wolfRayet', activity: 0.8, coronaScale: 3.2, seed: 31 },
} as const satisfies Record<string, Look>;

interface Placed {
  star: Look;
  x: number;
  y: number;
  radius: number;
}

const TIME = 12;
const REL_BEAM = 0.6;

function bodyFor(star: Look, id: number, radius: number): BodySpec {
  return {
    id,
    kind: 'star',
    name: 'shot',
    parent: -1,
    orbit: null,
    radius,
    mass: 1,
    collide: 'burn',
    damage: 1,
    anchor: null,
    heat: null,
    scoop: null,
    spin: null,
    decay: null,
    pulsation: null,
    visual: { type: 'star', ...star },
  };
}

function draw(
  shot: ShotContext,
  placed: readonly Placed[],
  view: 'transit' | 'cruise',
  beta = 0,
): void {
  const scene = new Scene();
  const sky = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      glslVersion: GLSL3,
      depthTest: false,
      depthWrite: false,
      uniforms: { uSize: { value: new Vector2(shot.width, shot.height) } },
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: skyFrag,
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  scene.add(sky);

  // Both cameras show 100 world units of height at z = 0.
  const aspect = shot.width / shot.height;
  const camera =
    view === 'transit'
      ? new OrthographicCamera(-50 * aspect, 50 * aspect, 50, -50, 1, 1000)
      : new PerspectiveCamera(50, aspect, 0.1, 1000);
  camera.position.z = view === 'transit' ? 300 : 50 / Math.tan((25 * Math.PI) / 180);
  camera.updateMatrixWorld();
  if (beta > 0) {
    const { shared } = shot.ctx;
    shared.uBlackbodyLUT.value = makeBlackbodyLUT();
    shared.uRelBeta.value = beta;
    shared.uRelGamma.value = 1 / Math.sqrt(1 - beta * beta);
    shared.uRelBeam.value = REL_BEAM;
    shared.uRelBetaDir.value.set(0, 0, -1);
    shared.uRelCamPos.value.copy(camera.position);
  }

  placed.forEach(({ star, x, y, radius }, id) => {
    const body = bodyFor(star, id, radius);
    const starView = createStarView(body, { type: 'star', ...star }, shot.ctx);
    starView.object.position.set(x, y, 0);
    scene.add(starView.object);
    starView.update({ time: TIME, dt: 0, lights: [], camera, modeBlend: 0 }, radius);
  });
  shot.present(scene, camera);
}

const LINEUP: Placed[] = [
  { star: STARS.redGiant, x: -61, y: 0, radius: 21 },
  { star: STARS.blueGiant, x: -20, y: 0, radius: 12 },
  { star: STARS.sunlike, x: 7, y: 0, radius: 7.5 },
  { star: STARS.wolfRayet, x: 31, y: 0, radius: 5 },
  { star: STARS.redDwarf, x: 51, y: 0, radius: 4.5 },
  { star: STARS.brownDwarf, x: 66, y: 0, radius: 3.5 },
  { star: STARS.whiteDwarf, x: 80, y: 0, radius: 1.8 },
];

const single = (id: string, star: Look, radius: number, view: 'transit' | 'cruise'): ShotDef => ({
  id,
  expect: { minLuma: 0.03, maxLuma: 0.65, minCoverage: 0.9, maxClipped: 0.25 },
  setup: (shot) => draw(shot, [{ star, x: 0, y: 0, radius }], view),
});

const shots: ShotDef[] = [
  single('star-sunlike', STARS.sunlike, 22, 'transit'),
  single('star-red-dwarf', STARS.redDwarf, 20, 'transit'),
  single('star-blue-giant', STARS.blueGiant, 24, 'cruise'),
  // 60% of the frame height.
  single('star-red-giant', STARS.redGiant, 30, 'transit'),
  single('star-supergiant', STARS.supergiant, 33, 'cruise'),
  single('star-white-dwarf', STARS.whiteDwarf, 6, 'transit'),
  single('star-brown-dwarf', STARS.brownDwarf, 20, 'cruise'),
  single('star-wolf-rayet', STARS.wolfRayet, 11, 'transit'),
  {
    id: 'star-lineup',
    expect: { minLuma: 0.03, maxLuma: 0.6, minCoverage: 0.9, maxClipped: 0.2 },
    setup: (shot) => draw(shot, LINEUP, 'transit'),
  },
  {
    // Flying at the lineup at half light speed: smaller, hotter, bluer.
    id: 'star-relativity',
    expect: { minLuma: 0.03, maxLuma: 0.6, minCoverage: 0.9, maxClipped: 0.2 },
    setup: (shot) => draw(shot, LINEUP, 'cruise', 0.5),
  },
  // Our worst cases for reading as a star: just turning blue, and very hot and large.
  single('star-white', { ...STARS.sunlike, tempK: 9000 }, 20, 'transit'),
  single('star-blue-supergiant', { ...STARS.supergiant, tempK: 38000 }, 28, 'transit'),
  {
    // Each star just below and just above the far-version threshold: the rows should match.
    id: 'star-lod-match',
    expect: { minLuma: 0.01, maxLuma: 0.3, minCoverage: 0.8 },
    setup: (shot) =>
      draw(
        shot,
        Object.values(STARS).flatMap((star, i) =>
          [23, 30].map((px, row) => ({
            star,
            x: -70 + 20 * i,
            y: 12 - 24 * row,
            radius: (px * 50) / 720,
          })),
        ),
        'transit',
      ),
  },
  {
    id: 'star-small',
    expect: { minLuma: 0.01, maxLuma: 0.3, minCoverage: 0.8 },
    setup: (shot) =>
      // Diameters 20, 23, 27, 32 and 40 px: the first two use the far version.
      draw(
        shot,
        [20, 23, 27, 32, 40].map((px, i) => ({
          star: [STARS.whiteDwarf, STARS.sunlike, STARS.sunlike, STARS.redDwarf, STARS.blueGiant][
            i
          ]!,
          x: -60 + 30 * i,
          y: 0,
          radius: (px * 50) / 720,
        })),
        'transit',
      ),
  },
];
export default shots;
