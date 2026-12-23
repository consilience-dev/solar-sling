import {
  Color,
  DataTexture,
  DataUtils,
  FloatType,
  HalfFloatType,
  Mesh,
  MeshBasicMaterial,
  type PerspectiveCamera,
  RGBAFormat,
  RingGeometry,
  type ShaderMaterial,
  SphereGeometry,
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
import { createStage, DEG, mapCamera, orbitCamera, STELLAR, type Stage } from './stage';

/** Shots that measure their own pixels and fail when the picture disagrees with the physics. */
const TUNING = {
  ringTolerance: 0.05,
  shadowTolerance: 0.04,
  dopplerTolerance: 0.15,
  spokes: 72,
  lens: { distance: 40, depth: 60, size: 1024, cells: 24, dot: 0.012 },
};
const EXPECT = { minLuma: 0.005, maxLuma: 0.6, minCoverage: 0.2, maxClipped: 0.3 };

const half = DataUtils.fromHalfFloat;

const floatTexture = (size: number, texel: (x: number, y: number) => number[]) => {
  const data = new Float32Array(size * size * 4);
  for (let j = 0, k = 0; j < size; j++)
    for (let i = 0; i < size; i++, k += 4) data.set(texel((i + 0.5) / size, (j + 0.5) / size), k);
  const texture = new DataTexture(data, size, size, RGBAFormat, FloatType);
  texture.needsUpdate = true;
  return texture;
};

/**
 * Linear HDR pixels of the scene, before any post-processing. Half float like the game's own target,
 * because the hole can only copy the frame from one of those.
 */
function readHdr({ ctx, width, height }: ShotContext, stage: Stage) {
  const target = new WebGLRenderTarget(width, height, { type: HalfFloatType });
  const { renderer } = ctx;
  renderer.setRenderTarget(target);
  renderer.clear();
  renderer.render(stage.scene, stage.camera);
  const pixels = new Uint16Array(width * height * 4);
  renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
  renderer.setRenderTarget(null);
  target.dispose();
  return (x: number, y: number): [number, number, number] => {
    const k = 4 * (Math.floor(y) * width + Math.floor(x));
    return [half(pixels[k]!), half(pixels[k + 1]!), half(pixels[k + 2]!)];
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

/**
 * A danger zone under the hole and a ship over it. Only the sky may bend: a bent zone would tell the
 * player that the wrong place is deadly.
 */
const bystanders: ShotDef = {
  id: 'bh-check-bystanders',
  expect: EXPECT,
  setup(shot) {
    const tall = 34;
    const stage = createStage(shot, mapCamera(shot, tall), { palette: 'teal' });
    const flat = { transparent: true, depthWrite: false } as const;
    const zoneAt = { inner: 7.5, outer: 9.5 };
    const zone = new Mesh(
      new RingGeometry(zoneAt.inner, zoneAt.outer, 128),
      new MeshBasicMaterial({ ...flat, color: new Color(3, 0, 0), opacity: 0.5 }),
    );
    zone.position.z = -5;
    const waveAt = { inner: 6.2, outer: 7.1, glow: 0.4 };
    const wave = new Mesh(
      new RingGeometry(waveAt.inner, waveAt.outer, 128),
      new MeshBasicMaterial({ ...flat, color: new Color(0, 0, 1), opacity: waveAt.glow }),
    );
    wave.position.z = -5;
    const ship = new Mesh(
      new SphereGeometry(0.7, 24, 16),
      new MeshBasicMaterial({ color: new Color(0, 3, 0) }),
    );
    ship.position.set(5.4, 0, 10);
    stage.scene.add(zone, wave, ship);
    // Bright stars behind the wave, part of the sky and so bent away from where they were drawn.
    const starAt = { count: 24, radius: 6.65, size: 0.14, light: 4 };
    const starLook = new MeshBasicMaterial({ color: new Color().setScalar(starAt.light) });
    for (let i = 0; i < starAt.count; i++) {
      const star = new Mesh(new SphereGeometry(starAt.size / 2, 8, 6), starLook);
      const turn = (2 * Math.PI * i) / starAt.count;
      star.position.set(starAt.radius * Math.cos(turn), starAt.radius * Math.sin(turn), -20);
      star.renderOrder = -900;
      stage.scene.add(star);
    }
    stage.add({ ...STELLAR, disk: null, spin: 0 });
    stage.update(0, 0);
    const at = readHdr(shot, stage);
    const unit = shot.height / tall;
    const slack = 2 / unit;
    let strayZone = 0;
    let strayShip = 0;
    let lostZone = 0;
    let specks = 0;
    let broken = 0;
    for (let y = 0; y < shot.height; y++) {
      for (let x = 0; x < shot.width; x++) {
        const [r, g, b] = at(x, y);
        if (!(Math.min(r, g, b) >= 0)) broken++;
        const wx = (x + 0.5 - shot.width / 2) / unit;
        const wy = (y + 0.5 - shot.height / 2) / unit;
        const d = Math.hypot(wx, wy);
        const toShip = Math.hypot(wx - ship.position.x, wy);
        const isRed = r > 0.7 && r > 3 * Math.max(g, b);
        if (isRed && (d < zoneAt.inner - slack || d > zoneAt.outer + slack)) strayZone++;
        if (!(r > 1.2) && d > zoneAt.inner + slack && d < zoneAt.outer - slack) lostZone++;
        // The wave adds the same light everywhere. A bright sky hides part of it, a hole in it is a bug.
        const inWave = d > waveAt.inner + slack && d < waveAt.outer - slack;
        if (inWave && b < 0.6 * waveAt.glow) specks++;
        if (g > 0.7 && g > 3 * Math.max(r, b) && toShip > 0.7 + slack) strayShip++;
      }
    }
    Object.assign(shot.ui.dataset, { strayZone, strayShip, lostZone, specks, broken });
    if (strayZone + strayShip + lostZone + specks + broken > 0)
      throw new Error(
        `pixels: ${strayZone} of bent zone, ${lostZone} of missing zone, ${strayShip} of ghost ship, ${specks} of dark specks, ${broken} below zero`,
      );
    shot.present(stage.scene, stage.camera);
  },
};

export default [bystanders, lensGrid, shadow, doppler, tiers];
