import {
  DataTexture,
  FloatType,
  type Mesh,
  type PerspectiveCamera,
  RGBAFormat,
  type ShaderMaterial,
  Vector3,
  WebGLRenderTarget,
} from 'three';
import type { ShotContext, ShotDef } from '../../../shots/types';
import {
  einsteinRadius,
  gasDoppler,
  impactOf,
  rayAtAngle,
  rayFor,
  SHADOW_RADIUS,
  trace,
} from '../geodesic';
import { createStage, DEG, orbitCamera, STELLAR, type Stage } from './stage';

/** Shots that measure their own pixels and fail when the picture disagrees with the physics. */
const TUNING = {
  ringTolerance: 0.05,
  shadowTolerance: 0.04,
  dopplerTolerance: 0.15,
  spokes: 72,
  lens: { distance: 40, depth: 60, size: 1024, cells: 24, dot: 0.012 },
};
const EXPECT = { minLuma: 0.005, maxLuma: 0.6, minCoverage: 0.2, maxClipped: 0.3 };

const floatTexture = (size: number, texel: (x: number, y: number) => number[]) => {
  const data = new Float32Array(size * size * 4);
  for (let j = 0, k = 0; j < size; j++)
    for (let i = 0; i < size; i++, k += 4) data.set(texel((i + 0.5) / size, (j + 0.5) / size), k);
  const texture = new DataTexture(data, size, size, RGBAFormat, FloatType);
  texture.needsUpdate = true;
  return texture;
};

/** Linear HDR pixels of the scene, before any post-processing. */
function readHdr({ ctx, width, height }: ShotContext, stage: Stage) {
  const target = new WebGLRenderTarget(width, height, { type: FloatType });
  const { renderer } = ctx;
  renderer.setRenderTarget(target);
  renderer.clear();
  renderer.render(stage.scene, stage.camera);
  const pixels = new Float32Array(width * height * 4);
  renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
  renderer.setRenderTarget(null);
  target.dispose();
  return (x: number, y: number): [number, number, number] => {
    const k = 4 * (Math.floor(y) * width + Math.floor(x));
    return [pixels[k]!, pixels[k + 1]!, pixels[k + 2]!];
  };
}

/** Impact parameter of the ray through a point `px` pixels from the centre of the picture. */
function impactAt(px: number, camera: PerspectiveCamera, height: number, distance: number): number {
  const angle = Math.atan((px * Math.tan((camera.fov * DEG) / 2)) / (height / 2));
  return impactOf(rayAtAngle(angle, distance));
}

/** First distance from the centre, along each spoke, where `hit` is true. */
function scan(shot: ShotContext, hit: (x: number, y: number) => boolean): number[] {
  const found: number[] = [];
  for (let i = 0; i < TUNING.spokes; i++) {
    const a = (2 * Math.PI * (i + 0.5)) / TUNING.spokes;
    for (let r = 2; r < shot.height / 2 - 1; r += 0.25) {
      if (!hit(shot.width / 2 + r * Math.cos(a), shot.height / 2 + r * Math.sin(a))) continue;
      found.push(r);
      break;
    }
  }
  if (found.length < TUNING.spokes) throw new Error(`only ${found.length} spokes found an edge`);
  return found;
}

const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;

function compare(what: string, got: number, want: number, tolerance: number, ui: HTMLElement) {
  ui.dataset[what] = `${got.toFixed(4)} (expected ${want.toFixed(4)})`;
  if (!(Math.abs(got / want - 1) <= tolerance))
    throw new Error(`${what}: measured ${got.toFixed(4)}, expected ${want.toFixed(4)}`);
}

const lensGrid: ShotDef = {
  id: 'bh-lens-grid',
  expect: EXPECT,
  setup(shot) {
    const { distance, depth, size, cells, dot } = TUNING.lens;
    const camera = orbitCamera(shot, distance, 90 * DEG, 32);
    const stage = createStage(shot, camera, { clouds: 0 });
    const aspect = shot.width / shot.height;
    // A red dot straight behind the hole. Its image must be a ring.
    const grid = floatTexture(size, (x, y) => {
      const u = (x - 0.5) * aspect;
      const v = y - 0.5;
      if (Math.hypot(u, v) < dot) return [6, 0, 0, 1];
      const odd = (Math.floor(u * cells) + Math.floor(v * cells)) & 1;
      return odd ? [0.02, 0.09, 0.2, 1] : [0.12, 0.3, 0.42, 1];
    });
    const view = stage.add({ ...STELLAR, disk: null, spin: 0 });
    view.setLensSource(grid, 'screen');
    view.setLensDepth(depth);
    stage.update(0, 1);
    const at = readHdr(shot, stage);
    const red = (x: number, y: number) => {
      const [r, g] = at(x, y);
      return r > 1.5 && g < 0.2;
    };
    const inner = mean(scan(shot, red));
    // The outer edge of the ring: first pixel past the inner edge that is no longer red.
    const outer = mean(
      scan(shot, (x, y) => {
        const r = Math.hypot(x - shot.width / 2, y - shot.height / 2);
        return r > inner + 2 && !red(x, y);
      }),
    );
    const ring = impactAt((inner + outer) / 2, camera, shot.height, distance);
    compare('einsteinRing', ring, einsteinRadius(distance, depth), TUNING.ringTolerance, shot.ui);
    shot.present(stage.scene, camera);
    grid.dispose();
  },
};

const shadow: ShotDef = {
  id: 'bh-check-shadow',
  expect: EXPECT,
  setup(shot) {
    const distance = 26;
    const camera = orbitCamera(shot, distance, 80 * DEG, 40);
    const stage = createStage(shot, camera, { clouds: 0 });
    stage.add({ ...STELLAR, spin: 0 });
    stage.update(7.3, 1);
    const at = readHdr(shot, stage);
    const edge = mean(scan(shot, (x, y) => Math.max(...at(x, y)) > 0.25));
    const radius = impactAt(edge, camera, shot.height, distance);
    compare('shadowRadius', radius, SHADOW_RADIUS, TUNING.shadowTolerance, shot.ui);
    shot.present(stage.scene, camera);
  },
};

const doppler: ShotDef = {
  id: 'bh-check-doppler',
  expect: EXPECT,
  setup(shot) {
    const distance = 26;
    const above = 20 * DEG;
    const camera = orbitCamera(shot, distance, above, 40);
    const stage = createStage(shot, camera, { clouds: 0 });
    const view = stage.add({ ...STELLAR, spin: 0 });
    // Even gas without dust, so that only the Doppler factor differs between the two sides.
    const even = floatTexture(1, () => [0.5, 0.5, 0.5, 0]);
    const { uniforms } = (view.object.children[0] as Mesh).material as ShaderMaterial;
    uniforms.uGas!.value = even;
    uniforms.uDust!.value = 0;
    stage.update(0, 1);
    const at = readHdr(shot, stage);
    for (const px of [150, 190, 230]) {
      const offset = (px * shot.height) / 720;
      const y = shot.height / 2;
      // Pixels at equal distances from the centre line, which runs between two columns.
      const left = Math.max(...at(shot.width / 2 - offset, y));
      const right = Math.max(...at(shot.width / 2 + offset - 1, y));
      const b = impactAt(offset, camera, shot.height, distance);
      const ray = rayFor(b, distance);
      // Level with the hole, the gas moves straight toward us on one side and away on the other.
      const u = trace(ray, 400, [Math.PI / 2]).at[0]!;
      const inward = Math.sqrt((1 / (b * b) - u * u * (1 - u)) / (1 - u));
      const along = (Math.cos(above) * u) / Math.hypot(u, inward);
      const ratio = gasDoppler(1 / u, along) / gasDoppler(1 / u, -along);
      const want = ratio ** (3 * shot.ctx.shared.uRelBeam.value);
      compare(`doppler${px}`, left / right, want, TUNING.dopplerTolerance, shot.ui);
    }
    shot.present(stage.scene, camera);
    even.dispose();
  },
};

/** The same two holes at every quality tier, low to ultra. They must look alike. */
const tiers: ShotDef = {
  id: 'bh-tiers',
  expect: EXPECT,
  setup(shot) {
    const stage = createStage(shot, orbitCamera(shot, 90, 18 * DEG, 36), { palette: 'teal' });
    const { quality } = shot.ctx;
    const saved = quality.tier;
    (['low', 'medium', 'high', 'ultra'] as const).forEach((tier, i) => {
      quality.tier = tier;
      const x = (i - 1.5) * 24;
      const pair = [
        stage.add({ ...STELLAR, spin: 0.3 }, new Vector3(x, 0, 13)),
        stage.add(
          { ...STELLAR, disk: { inner: 2.6, outer: 6.5, tempK: 5200 } },
          new Vector3(x, 0, -13),
        ),
      ];
      // Only these two, so the earlier ones keep their tier.
      const frame = { time: 7.3, dt: 0, lights: [], camera: stage.camera, modeBlend: 1 };
      for (const view of pair) view.update(frame, 1);
    });
    quality.tier = saved;
    shot.present(stage.scene, stage.camera);
  },
};

export default [lensGrid, shadow, doppler, tiers];
