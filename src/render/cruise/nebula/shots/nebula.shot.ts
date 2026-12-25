import {
  AdditiveBlending,
  BufferGeometry,
  DataTexture,
  Float32BufferAttribute,
  GLSL3,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  Vector4,
} from 'three';
import type { NebulaSpec, PaletteId, QualityTier } from '@/contracts';
import { makeRng } from '@/core/prng';
import { PALETTES } from '../../../core/palettes';
import type { ShotContext, ShotDef } from '../../../core/types';
import { installRelativityLUTs, setRelativity } from '../../../relativity/uniforms';
import { createNebulaField, type NebulaField, type NebulaItem } from '..';
import skyVert from '../glsl/nebula-rect.vert.glsl?raw';
import starsFrag from '../glsl/nebula-stars.frag.glsl?raw';
import starsVert from '../glsl/nebula-stars.vert.glsl?raw';
import skyFrag from '../glsl/shot-sky.frag.glsl?raw';

interface Setup {
  items: NebulaItem[];
  palette: PaletteId;
  fov?: number;
  beta?: number;
  /** World position and aim of the camera. */
  eye?: [number, number, number];
  look?: [number, number, number];
  band?: number;
  exposure?: number;
  /** A solid ball in sim coordinates, to check that clouds pass in front of it and behind it. */
  planet?: { x: number; y: number; z: number; radius: number };
  tier?: QualityTier;
  /** Waits until far clouds are stills, then moves the camera by this much. */
  stills?: [number, number, number];
}

const RADIUS = 500;
const DISTANCE = 860;
/** A cloud straight ahead. Sim coordinates: +z is forward. */
const ahead = (
  kind: NebulaSpec['kind'],
  palette: PaletteId,
  seed: number,
  over: Partial<NebulaSpec> = {},
): NebulaSpec => ({ x: 0, y: 0, z: DISTANCE, radius: RADIUS, kind, palette, seed, ...over });

function sky(ctx: ShotContext['ctx'], palette: PaletteId, band: number): Mesh {
  const material = new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: skyVert,
    fragmentShader: ctx.glsl(skyFrag),
    uniforms: {
      ...ctx.shared,
      uRect: { value: new Vector4(-1, -1, 1, 1) },
      uDeep: { value: PALETTES[palette][0] },
      uGlow: { value: PALETTES[palette][1] },
      uBand: { value: band },
    },
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new Mesh(new PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  return mesh;
}

const STARS = {
  count: 9000,
  distance: 40_000,
  /** Share and brightness of tiny, medium and bright stars. */
  classes: [
    { share: 0.9, lo: 0.02, hi: 0.16 },
    { share: 0.09, lo: 0.25, hi: 1 },
    { share: 0.01, lo: 2, hi: 7 },
  ],
  kelvin: [3000, 24_000] as const,
  defines: {
    SIZE_MIN: '4.0',
    SIZE_GAIN: '12.0',
    SIZE_MAX: '60.0',
    CORE_PX: '1.0',
    HALO: '0.06',
    NEAR_FADE: '1.0',
  },
};

/** Distant stars around the camera, for the clouds to dim. */
function stars({ ctx, height }: ShotContext): Points {
  const rng = makeRng(9);
  const position: number[] = [];
  const light: number[] = [];
  const eye = ctx.shared.uRelCamPos.value;
  for (let i = 0; i < STARS.count; i++) {
    const y = rng.range(-1, 1);
    const a = rng.range(0, 2 * Math.PI);
    const s = Math.sqrt(1 - y * y);
    const at = new Vector3(s * Math.cos(a), y, s * Math.sin(a));
    position.push(...at.multiplyScalar(STARS.distance).add(eye).toArray());
    const { lo, hi } = STARS.classes[rng.weighted(STARS.classes.map((c) => c.share))]!;
    const [cool, warm] = STARS.kelvin;
    light.push(cool * (warm / cool) ** (rng.float() ** 1.8), rng.range(lo, hi));
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('aLight', new Float32BufferAttribute(light, 2));
  const open = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  open.needsUpdate = true;
  const material = new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: ctx.glsl(starsVert),
    fragmentShader: starsFrag,
    defines: STARS.defines,
    uniforms: { ...ctx.shared, uClouds: { value: open }, uPixelScale: { value: height / 1080 } },
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = -900;
  return points;
}

function draw(shot: ShotContext, s: Setup): void {
  const { ctx, width, height } = shot;
  ctx.quality.tier = s.tier ?? 'high';
  installRelativityLUTs(ctx.shared);
  const camera = new PerspectiveCamera(s.fov ?? 60, width / height, 0.5, 60_000);
  camera.position.set(...(s.eye ?? [0, 0, 0]));
  camera.lookAt(...(s.look ?? [0, 0, -DISTANCE]));
  camera.updateMatrixWorld();
  const forward = new Vector3(0, 0, -1).transformDirection(camera.matrixWorld);
  setRelativity(ctx.shared, forward.multiplyScalar(s.beta ?? 0), camera.position, false);
  const scene = new Scene();
  scene.add(sky(ctx, s.palette, s.band ?? 0.5), stars(shot));
  const field: NebulaField = createNebulaField(ctx, s.items);
  scene.add(field.object);
  if (s.planet) {
    const { x, y, z, radius } = s.planet;
    const ball = new Mesh(
      new SphereGeometry(radius, 64, 32),
      new MeshBasicMaterial({ color: PALETTES[s.palette][2] }),
    );
    ball.position.set(x, y, -z);
    scene.add(ball);
    field.setSolids([{ position: ball.position, radius }]);
  }
  const look = () => {
    field.update({ time: 0, dt: 0, lights: [], camera, modeBlend: 1 });
    field.prepare();
  };
  look();
  if (s.stills) {
    // Each cloud is painted in four frames. Then the ship moves as far as it does before the next painting.
    for (let i = 0; i < 4 * s.items.length; i++) look();
    camera.position.add(new Vector3(...s.stills));
    camera.updateMatrixWorld();
    ctx.shared.uRelCamPos.value.copy(camera.position);
    look();
  }
  shot.present(scene, camera, { exposure: s.exposure ?? 1 });
  field.dispose();
}

const shot = (id: string, setup: Setup, over: Partial<ShotDef> = {}): ShotDef => ({
  id,
  expect: { minLuma: 0.02, maxLuma: 0.6, minCoverage: 0.6, maxClipped: 0.12 },
  setup: (context) => draw(context, setup),
  ...over,
});

/** The same cloud at three speeds. Faster means it looks smaller, so the camera moves in to match. */
const speeds: ReadonlyArray<readonly [beta: number, zoom: number]> = [
  [0, 1],
  [0.5, 0.62],
  [0.9, 0.3],
];

const palettes = Object.keys(PALETTES) as PaletteId[];

const FIELD: Setup = {
  palette: 'indigo',
  fov: 72,
  beta: 0.3,
  items: [
    ahead('emission', 'rose', 31, { x: -760, y: 150, z: 1350, radius: 820 }),
    ahead('reflection', 'indigo', 32, { x: 900, y: 360, z: 1700, radius: 720 }),
    ahead('dark', 'violet', 33, { x: 480, y: -420, z: 900, radius: 420 }),
    ahead('planetary', 'teal', 34, { x: 150, y: 430, z: 1500, radius: 210 }),
    ahead('remnant', 'amber', 35, { x: -80, y: -330, z: 2500, radius: 700 }),
  ],
};
const MOVED: [number, number, number] = [3, 0, -10];

const shots: ShotDef[] = [
  shot('neb-emission', { items: [ahead('emission', 'violet', 11)], palette: 'indigo' }),
  shot('neb-reflection', { items: [ahead('reflection', 'indigo', 5)], palette: 'indigo' }),
  shot('neb-dark', { items: [ahead('dark', 'crimson', 3)], palette: 'rose', band: 4 }),
  shot('neb-remnant', { items: [ahead('remnant', 'teal', 8)], palette: 'indigo' }),
  shot('neb-planetary', { items: [ahead('planetary', 'teal', 4)], palette: 'indigo' }),
  shot('neb-inside', {
    items: [ahead('emission', 'rose', 21)],
    palette: 'violet',
    eye: [60, 20, -DISTANCE + 260],
    look: [0, 0, -DISTANCE - 400],
    fov: 74,
    beta: 0.55,
  }),
  shot('neb-field', FIELD),
  // The next two have to look the same: clouds as stills, and marched from where the ship is by then.
  shot('neb-stills', { ...FIELD, stills: MOVED }),
  shot('neb-stills-live', {
    ...FIELD,
    eye: MOVED,
    look: [MOVED[0], MOVED[1], MOVED[2] - DISTANCE],
  }),
  shot('neb-hazard', {
    palette: 'teal',
    items: [
      { hazard: { kind: 'dust', x: 210, y: -20, z: 520, radius: 140, heatRate: 0.5 } },
      ahead('emission', 'teal', 41, { x: -330, y: 60, z: 1000, radius: 460 }),
    ],
  }),
  shot('neb-hazard-dark', {
    palette: 'rose',
    band: 2,
    items: [
      { hazard: { kind: 'darkCloud', x: -170, y: 0, z: 520, radius: 140, dragK: 0.1 } },
      ahead('emission', 'crimson', 42, { x: 330, y: 40, z: 1000, radius: 460 }),
    ],
  }),
  shot('neb-planet', {
    palette: 'teal',
    items: [ahead('emission', 'violet', 11), ahead('remnant', 'teal', 8, { x: 420, z: 1500 })],
    planet: { x: 60, y: -30, z: DISTANCE - 150, radius: 110 },
  }),
  shot('neb-low-tier', {
    palette: 'indigo',
    tier: 'low',
    items: [ahead('emission', 'violet', 11)],
  }),
  ...speeds.map(([beta, zoom]) =>
    shot(
      `neb-speed-${String(beta * 100).padStart(3, '0')}`,
      {
        items: [ahead('emission', 'violet', 11)],
        palette: 'indigo',
        beta,
        fov: (2 * Math.atan(Math.tan(Math.PI / 6) * zoom) * 180) / Math.PI,
      },
      { width: 640, height: 640 },
    ),
  ),
  ...palettes.map((id, i) =>
    shot(
      `neb-palette-${id}`,
      { items: [ahead('emission', id, 100 + i)], palette: id },
      { width: 640, height: 360 },
    ),
  ),
];
export default shots;
