import {
  type BufferGeometry,
  DataUtils,
  FloatType,
  Matrix3,
  Mesh,
  NearestFilter,
  type Object3D,
  PerspectiveCamera,
  type ShaderMaterial,
  Vector3,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import type { CruiseBackdrop } from '@/contracts';
import { aberrate } from '@/core/lorentz';
import { setRelativity } from '../../../relativity/uniforms';
import type { ShotContext, ShotDef } from '../../../shots/types';
import { FACES, SkyBaker } from '../bake';
import type { PlaceKind } from '../place';
import { type CruiseSky, createCruiseSky } from '../sky';
import { SkyStars } from '../stars';
import { brightestBlock, drawPanels, LEGS, makeSky } from './scene';

const TUNING = {
  stars: 1000,
  directionTolerance: 1e-4,
  betas: [0.3, 0.9, 0.995],
  /** Relative difference allowed between the sky pass at rest and the plain lookup. */
  restTolerance: 1e-3,
  /** Mean step across a cube edge, relative to the mean step between neighbours inside a face. */
  seamTolerance: 1.35,
  /** Speeds at which the brightness of the sky is measured, and the size of the measured squares, pixels. */
  glowBetas: [0, 0.6, 0.9, 0.99, 0.995],
  placeBetas: [0.1, 0.6, 0.95],
  glowBlock: 20,
  /** Limits agreed with the flight view: diffuse glow alone, and glow with the crowd of stars. */
  maxGlow: 0.7,
  maxCrowd: 0.8,
};

const floatTarget = (width: number, height: number) =>
  new WebGLRenderTarget(width, height, {
    type: FloatType,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
    depthBuffer: false,
  });

function render(
  renderer: WebGLRenderer,
  object: Object3D,
  camera: PerspectiveCamera,
  target: WebGLRenderTarget,
): Float32Array {
  const { width, height } = target;
  renderer.setRenderTarget(target);
  renderer.clear();
  renderer.render(object, camera);
  const pixels = new Float32Array(width * height * 4);
  renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
  renderer.setRenderTarget(null);
  return pixels;
}

/** Largest distance between where the shader puts a star and where core/lorentz puts it. */
function worstStar({ ctx, renderer }: ShotContext): number {
  const stars = new SkyStars(ctx, LEGS.localArm, {
    uGasA: { value: null },
    uGasB: { value: null },
  });
  stars.update(0);
  const probe = stars.probe(TUNING.stars);
  const target = floatTarget(TUNING.stars, 1);
  const camera = new PerspectiveCamera();
  // Off the origin and off the axes, so a sign or an offset that only works there shows up.
  const at = new Vector3(431, -77, -1290);
  const heading = new Vector3(0.3, -0.2, -0.93).normalize();
  setRelativity(ctx.shared, new Vector3(), at, false);
  const rest = render(renderer, probe, camera, target);
  let worst = 0;
  for (const beta of TUNING.betas) {
    const velocity = heading.clone().multiplyScalar(beta);
    setRelativity(ctx.shared, velocity, at, false);
    const seen = render(renderer, probe, camera, target);
    const want = new Vector3();
    for (let i = 0; i < TUNING.stars; i++) {
      const [x, y, z] = [rest[i * 4]!, rest[i * 4 + 1]!, rest[i * 4 + 2]!];
      if (Math.abs(x * x + y * y + z * z - 1) > 1e-3) throw new Error(`star ${i} was not drawn`);
      aberrate({ x, y, z }, velocity, want);
      worst = Math.max(worst, want.distanceTo(new Vector3().fromArray(seen, i * 4)));
    }
  }
  target.dispose();
  probe.material.dispose();
  stars.dispose();
  return worst;
}

/** Largest relative difference between the resting sky pass and the lookup without relativity. */
function worstRestPixel({ ctx, renderer }: ShotContext): number {
  const sky = createCruiseSky(LEGS.localArm, ctx);
  sky.bakeNow('start');
  const pass = sky.object.getObjectByName('milky-way') as Mesh<BufferGeometry, ShaderMaterial>;
  const camera = new PerspectiveCamera(70, 2, 1, 10);
  camera.rotation.set(0.2, 0.7, 0);
  camera.updateMatrixWorld();
  setRelativity(ctx.shared, new Vector3(), new Vector3(), false);
  const target = floatTarget(256, 128);
  const drawn = render(renderer, pass, camera, target);
  const lookup = pass.material.clone();
  lookup.uniforms = pass.material.uniforms;
  lookup.defines = { ...pass.material.defines, AT_REST: '' };
  const plain = new Mesh(pass.geometry, lookup);
  plain.frustumCulled = false;
  const want = render(renderer, plain, camera, target);
  let worst = 0;
  want.forEach((v, i) => {
    worst = Math.max(worst, Math.abs(drawn[i]! - v) / Math.max(v, 1e-3));
  });
  target.dispose();
  lookup.dispose();
  sky.dispose();
  return worst;
}

const checks: ShotDef = {
  id: 'sky-checks',
  width: 320,
  height: 180,
  expect: {},
  setup(shot) {
    const star = worstStar(shot);
    const rest = worstRestPixel(shot);
    shot.ui.dataset.note = `star ${star.toExponential(2)}, rest ${rest.toExponential(2)}`;
    if (!(star <= TUNING.directionTolerance))
      throw new Error(`a star is ${star} away from core/lorentz`);
    if (!(rest <= TUNING.restTolerance))
      throw new Error(`the resting sky differs from its bake by ${rest}`);
  },
};

/** Where each face goes in the picture, in face sizes: a cross with -z in the middle. */
const CROSS = [
  [2, 1],
  [0, 1],
  [1, 0],
  [1, 2],
  [3, 1],
  [1, 1],
] as const;

const faces: ShotDef = {
  id: 'sky-bake-faces',
  width: 1280,
  height: 960,
  expect: { minLuma: 0.01, minCoverage: 0.1 },
  setup({ ctx, renderer, ui }) {
    const baker = new SkyBaker(ctx, LEGS.localArm);
    while (!baker.startReady) baker.advance();
    const size = baker.start.light.width;
    const maps = FACES.map((_, i) => {
      const half = new Uint16Array(size * size * 4);
      renderer.readRenderTargetPixels(baker.start.light, 0, 0, size, size, half, i);
      return Float32Array.from({ length: size * size }, (_, k) =>
        Math.sqrt(
          DataUtils.fromHalfFloat(half[k * 4]!) + DataUtils.fromHalfFloat(half[k * 4 + 2]!),
        ),
      );
    });
    baker.dispose();

    const sheet = document.createElement('canvas');
    sheet.width = size * 4;
    sheet.height = size * 3;
    sheet.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;background:#101018';
    const paper = sheet.getContext('2d')!;
    maps.forEach((map, i) => {
      const image = paper.createImageData(size, size);
      map.forEach((v, k) => {
        // Cube maps are stored as seen from outside. Mirror each face to show the view from inside.
        const row = k - (k % size);
        image.data.set([v * 130, v * 130, v * 130, 255], (row + size - 1 - (k % size)) * 4);
      });
      paper.putImageData(image, CROSS[i]![0] * size, CROSS[i]![1] * size);
    });
    ui.append(sheet);

    const seam = seamStep(maps, size);
    ui.dataset.note = `seam ${seam.toFixed(3)}`;
    if (!(seam <= TUNING.seamTolerance))
      throw new Error(`steps across cube edges are ${seam.toFixed(2)} times those inside a face`);
  },
};

/** Mean step between texels on both sides of a cube edge, relative to steps just inside the edge. */
function seamStep(maps: readonly Float32Array[], size: number): number {
  const frames = FACES.map((columns) => new Matrix3().fromArray([...columns]));
  const inverse = frames.map((m) => m.clone().invert());
  const texel = (d: Vector3): number => {
    for (let f = 0; f < 6; f++) {
      const p = d.clone().applyMatrix3(inverse[f]!);
      if (p.z <= 0 || Math.abs(p.x) > p.z || Math.abs(p.y) > p.z) continue;
      const i = Math.min(size - 1, Math.floor(((p.x / p.z + 1) / 2) * size));
      const j = Math.min(size - 1, Math.floor(((p.y / p.z + 1) / 2) * size));
      return maps[f]![j * size + i]!;
    }
    throw new Error('direction outside the cube');
  };
  let across = 0;
  let inside = 0;
  const at = (k: number) => ((k + 0.5) / size) * 2 - 1;
  for (let f = 0; f < 6; f++) {
    for (let k = 1; k < size - 1; k++) {
      for (const [sx, sy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const value = (depth: number) => {
          const e = at(size - 1 - depth);
          const p = new Vector3(sx === 0 ? at(k) : sx * e, sy === 0 ? at(k) : sy * e, 1);
          return texel(p.applyMatrix3(frames[f]!));
        };
        across += Math.abs(value(-1) - value(0));
        inside += Math.abs(value(0) - value(1));
      }
    }
  }
  return across / inside;
}

/** Measures the brightest patch of glow and of crowd at each speed. Throws above the limits. */
function judgeBrightness(
  shot: ShotContext,
  name: string,
  sky: CruiseSky,
  leg: CruiseBackdrop,
  stages: readonly number[],
  betas: readonly number[],
): void {
  const notes: string[] = [];
  const over: string[] = [];
  const stars = sky.object.getObjectByName('sky-stars')!;
  for (const progress of stages) {
    for (const beta of betas) {
      const [glow, crowd] = [false, true].map((visible) => {
        stars.visible = visible;
        drawPanels(shot, [{ sky, leg, beta, progress }]);
        return brightestBlock(shot, TUNING.glowBlock);
      }) as [number, number];
      const note = `${name} ${progress} ${beta}c: ${glow.toFixed(2)} ${crowd.toFixed(2)}`;
      notes.push(note);
      if (glow > TUNING.maxGlow || crowd > TUNING.maxCrowd) over.push(note);
    }
  }
  shot.ui.dataset.note = notes.join('; ');
  if (over.length > 0) throw new Error(`too bright: ${over.join('; ')}`);
}

/**
 * The sky must never wash out what is in front of it. Measured on the final picture, after bloom,
 * exposure and tone mapping, for every kind of place and speed.
 */
const brightness = Object.entries(LEGS).map(
  ([name, leg]): ShotDef => ({
    id: `sky-brightness-${name.toLowerCase()}`,
    width: 640,
    height: 360,
    expect: {},
    setup(shot) {
      judgeBrightness(shot, name, makeSky(shot, leg, 'all'), leg, [0, 1], TUNING.glowBetas);
    },
  }),
);

const KINDS: PlaceKind[] = ['open', 'plane', 'cluster', 'halo', 'bulge', 'darkCloud', 'remnant'];

/** The same limits for every kind of place, at low, middle and high speed. */
const placeBrightness = KINDS.map(
  (kind): ShotDef => ({
    id: `sky-brightness-place-${kind.toLowerCase()}`,
    width: 640,
    height: 360,
    expect: {},
    setup(shot) {
      const leg = LEGS.localArm;
      const { paletteFrom: palette } = leg;
      const sky = createCruiseSky(leg, shot.ctx, { kind, seed: 4131, palette, accent: 'amber' });
      sky.bakeNow('start');
      judgeBrightness(shot, kind, sky, leg, [0], TUNING.placeBetas);
    },
  }),
);

export default [checks, faces, ...brightness, ...placeBrightness] satisfies ShotDef[];
