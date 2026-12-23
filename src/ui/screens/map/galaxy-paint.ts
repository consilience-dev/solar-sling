import type { GalaxyMap, RegionId } from '@/contracts';
import { makeRng } from '@/core';
import type { ChartLayout } from './layout';

/** Paints the Milky Way from above on a 2D canvas, stretched to fit the chart so each region sits at its layers. */

const TUNING = {
  /** The clouds are painted this many times smaller and scaled up. */
  cloudScale: 2.6,
  maxCloudPixels: 170_000,
  /** Painting pauses after this long to keep the page responsive. */
  sliceMs: 7,
  arms: 4,
  /** Lower winds the arms tighter. */
  pitch: 0.36,
  barAngle: 0.5,
  stars: 1500,
  /** Overall brightness of the clouds: labels sit on top. */
  exposure: 0.92,
  /** The picture continues this far past the ship, in chart distances. */
  rim: 1.5,
};

type Rgb = readonly [number, number, number];
/** Deep, shadow, mid, bright, accent: art bible §3 by the region mapping there. */
const PALETTE: Record<RegionId, readonly string[]> = {
  localArm: ['#06061a', '#1b1a5e', '#4a3fd1', '#8f8cff', '#6fe3f2'],
  sagittariusArm: ['#12040f', '#4a0f2e', '#b3234f', '#ff6a5c', '#ff9ccb'],
  scutumArm: ['#03120f', '#0b4a3c', '#18a57a', '#6ff2c0', '#6fe3f2'],
  normaArm: ['#0c0518', '#3b1466', '#8a3fd6', '#d98cff', '#8f8cff'],
  bulge: ['#120a03', '#5a3208', '#d9861b', '#ffc65c', '#ff6a5c'],
  cmz: ['#14060f', '#5c1846', '#d4479a', '#ff9ccb', '#ffc65c'],
  nuclearCluster: ['#0a0a1c', '#3b1466', '#d9861b', '#ffc65c', '#ffe9b8'],
  sgrA: ['#0c0518', '#3b1466', '#d9861b', '#ffc65c', '#fff3d6'],
};
export const regionColour = (id: RegionId): string => PALETTE[id][3]!;

const linear = (hex: string): Rgb => {
  const n = Number.parseInt(hex.slice(1), 16);
  const c = (v: number) => ((v & 255) / 255) ** 2.2;
  return [c(n >> 16), c(n >> 8), c(n)];
};
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/** Tiling value noise from a seeded table: fast enough to paint a screen on the CPU. */
function makeNoise(seed: number) {
  const size = 256;
  const table = new Float32Array(size * size);
  const rng = makeRng(seed);
  for (let i = 0; i < table.length; i++) table[i] = rng.float();
  const noise = (x: number, y: number): number => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    let u = x - xi;
    let v = y - yi;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    const x0 = xi & 255;
    const x1 = (xi + 1) & 255;
    const y0 = (yi & 255) << 8;
    const y1 = ((yi + 1) & 255) << 8;
    const top = table[y0 | x0]! + (table[y0 | x1]! - table[y0 | x0]!) * u;
    const low = table[y1 | x0]! + (table[y1 | x1]! - table[y1 | x0]!) * u;
    return top + (low - top) * v;
  };
  const fbm = (x: number, y: number): number =>
    noise(x, y) * 0.52 +
    noise(x * 2.1 + 17, y * 2.1 + 5) * 0.27 +
    noise(x * 4.3 + 41, y * 4.3 + 23) * 0.14 +
    noise(x * 8.7 + 7, y * 8.7 + 61) * 0.07;
  return { noise, fbm };
}

/** Region colours by distance from the centre in chart units, blended across borders. */
function regionRamp(map: GalaxyMap, layout: ChartLayout) {
  const stops = map.layers.map((ids, k) => ({
    d: layout.reach[k] ?? 0,
    colours: PALETTE[map.nodes[ids[0] ?? 0]?.region ?? 'localArm'].map(linear),
  }));
  stops.reverse(); // centre first
  const steps = 256;
  const span = (layout.reach[0] ?? 1) * TUNING.rim;
  const ramp = new Float32Array(steps * 15);
  for (let i = 0; i < steps; i++) {
    const d = (i / (steps - 1)) * span;
    let k = stops.findIndex((s) => s.d >= d);
    if (k < 0) k = stops.length - 1;
    const b = stops[k]!;
    const a = stops[Math.max(k - 1, 0)]!;
    const t = b.d > a.d ? smooth(0, 1, (d - a.d) / (b.d - a.d)) : 1;
    for (let c = 0; c < 15; c++) {
      const from = a.colours[Math.floor(c / 3)]![c % 3]!;
      const to = b.colours[Math.floor(c / 3)]![c % 3]!;
      ramp[i * 15 + c] = from + (to - from) * t;
    }
  }
  const indexOf = (d: number) => Math.min(Math.round((d / span) * (steps - 1)), steps - 1) * 15;
  return { ramp, indexOf };
}

/** Everything about one spot of the galaxy that does not depend on colour. */
function makeShape(layout: ChartLayout, seed: number) {
  const { noise, fbm } = makeNoise(seed);
  const { frame, aspect } = layout;
  const disc = Math.max(frame.shipY - frame.coreY, 1);
  const wind = 1 / TUNING.pitch;
  const [barCos, barSin] = [Math.cos(TUNING.barAngle), Math.sin(TUNING.barAngle)];
  const out = { d: 0, cloud: 0, arm: 0, dust: 0, knots: 0, core: 0, heart: 0, streak: 0 };
  return (px: number, py: number) => {
    const x = (px - frame.coreX) / aspect;
    const y = py - frame.coreY;
    const d = Math.hypot(x, y);
    const r = d / disc;
    const wx = fbm(x * 0.011 + 3, y * 0.011 + 9) - 0.5;
    const wy = fbm(x * 0.011 + 31, y * 0.011 + 47) - 0.5;
    const angle = Math.atan2(y, x);
    const turn = Math.log(r + 0.05) * wind;
    const spiral = angle + turn + wx * 1.5;
    // Brush marks run along the arms: fine across them, long along them.
    const along = noise(
      Math.cos(spiral) * 5 + turn * 3.2 + 60,
      Math.sin(spiral) * 5 + turn * 3.2 + 60,
    );
    const wave = Math.cos(spiral * TUNING.arms);
    const strong = 0.72 + 0.28 * Math.cos(spiral * 2 + 0.6);
    const cloud = fbm(x * 0.022 + wx * 3.4 + 80, y * 0.022 + wy * 3.4 + 80);
    const ridge = 1 - Math.abs(fbm(x * 0.03 + wy * 5 + 120, y * 0.03 + wx * 5 + 20) * 2 - 1);
    const bx = x * barCos + y * barSin;
    const by = y * barCos - x * barSin;
    const bar = Math.exp(-((bx / (disc * 0.2)) ** 2) - (by / (disc * 0.075)) ** 2);
    out.d = d;
    out.cloud = cloud;
    out.arm = (0.5 + 0.5 * wave) ** 1.7 * strong;
    out.dust =
      smooth(0.35, 0.95, Math.cos(spiral * TUNING.arms + 1.15)) *
      smooth(0.25, 1, ridge * 0.45 + cloud * 0.6) *
      smooth(0.05, 0.2, r);
    out.knots = smooth(0.62, 0.8, ridge * cloud * 1.7) * out.arm;
    out.core = Math.exp(-r * 6) * 0.42 + bar * 0.4;
    out.heart = Math.exp(-r * 17) * 2.6 + bar * bar * 0.3;
    out.streak = along;
    return out;
  };
}

export interface PaintJob {
  cancel(): void;
}

/**
 * Paints in slices between frames and calls `done` when finished. The canvas keeps its old picture until
 * then, so a resize never flashes.
 */
export function paintGalaxy(
  canvas: HTMLCanvasElement,
  map: GalaxyMap,
  layout: ChartLayout,
  pixelRatio: number,
  done: () => void,
): PaintJob {
  const T = TUNING;
  const { width, height } = layout.frame;
  const shrink = Math.max(T.cloudScale, Math.sqrt((width * height) / T.maxCloudPixels));
  const w = Math.max(Math.round(width / shrink), 1);
  const h = Math.max(Math.round(height / shrink), 1);
  const clouds = document.createElement('canvas');
  clouds.width = w;
  clouds.height = h;
  const soft = clouds.getContext('2d');
  const ctx = canvas.getContext('2d');
  if (!soft || !ctx) {
    done();
    return { cancel() {} };
  }
  const image = soft.createImageData(w, h);
  const shapeAt = makeShape(layout, map.seed);
  const { ramp, indexOf } = regionRamp(map, layout);
  const tone = (v: number) => 255 * (1 - Math.exp(-v * T.exposure)) ** (1 / 2.2);
  const disc = Math.max(layout.frame.shipY - layout.frame.coreY, 1);

  let row = 0;
  let frame = 0;
  let cancelled = false;

  function paintRow(j: number) {
    const py = ((j + 0.5) / h) * height;
    for (let i = 0; i < w; i++) {
      const s = shapeAt(((i + 0.5) / w) * width, py);
      const k = indexOf(s.d);
      const fade = 1 - smooth(1.0, T.rim, s.d / disc) * 0.75;
      const body =
        (0.06 + 1.05 * s.arm) * smooth(0.12, 0.8, s.cloud * 0.8 + s.streak * 0.34) * fade;
      const mid = smooth(0.02, 0.75, body);
      const bright = smooth(0.42, 1, body) * (0.55 + 0.6 * s.streak);
      const dark = 1 - 0.72 * s.dust;
      const p = (j * w + i) * 4;
      for (let c = 0; c < 3; c++) {
        const deep = ramp[k + c]!;
        const shadow = ramp[k + 3 + c]!;
        let v = deep + (shadow - deep) * (0.25 + 0.75 * fade * smooth(0.1, 0.55, s.cloud));
        v += (ramp[k + 6 + c]! - v) * mid * 0.72;
        v += ramp[k + 9 + c]! * bright * 0.34;
        v += ramp[k + 12 + c]! * s.knots * 0.5;
        v *= dark;
        v += s.core * (0.7 + 0.6 * s.streak) * CORE[c]! + s.heart * HEART[c]!;
        image.data[p + c] = tone(v) + (s.streak - 0.5) * 2;
      }
      image.data[p + 3] = 255;
    }
  }

  function finish() {
    soft!.putImageData(image, 0, 0);
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    ctx!.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    ctx!.imageSmoothingQuality = 'high';
    ctx!.drawImage(clouds, 0, 0, width, height);
    paintStars(ctx!, map.seed, layout, shapeAt);
    done();
  }

  function slice() {
    const until = performance.now() + T.sliceMs;
    do {
      paintRow(row++);
    } while (row < h && performance.now() < until);
    if (cancelled) return;
    if (row < h) frame = requestAnimationFrame(slice);
    else finish();
  }
  frame = requestAnimationFrame(slice);
  return {
    cancel() {
      cancelled = true;
      cancelAnimationFrame(frame);
    },
  };
}

/** The core's glow is orange at its edge and white at its heart. */
const CORE: Rgb = [1.0, 0.52, 0.2];
const HEART: Rgb = [1.0, 0.9, 0.72];
const STAR_TINTS = ['#ffffff', '#bcd2ff', '#9fc0ff', '#ffe3bd', '#ffc48a', '#ff9f7a'];

function paintStars(
  ctx: CanvasRenderingContext2D,
  seed: number,
  layout: ChartLayout,
  shapeAt: ReturnType<typeof makeShape>,
) {
  const { width, height } = layout.frame;
  const rng = makeRng(seed + 1);
  const unit = Math.max(Math.min(width / 1280, height / 720), 0.7);
  const count = Math.round((TUNING.stars * width * height) / (1280 * 720) / unit ** 2);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < count; i++) {
    const x = rng.float() * width;
    const y = rng.float() * height;
    const s = shapeAt(x, y);
    if (rng.float() > 0.35 + s.arm * 0.6 + s.core) continue;
    const rank = rng.float();
    const size = (rank > 0.992 ? 1.7 : rank > 0.9 ? 1.05 : 0.6) * unit;
    ctx.globalAlpha = (rank > 0.9 ? 0.9 : 0.25 + 0.4 * rng.float()) * (1 - 0.7 * s.dust);
    ctx.fillStyle = rng.pick(STAR_TINTS);
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    if (rank > 0.992) {
      const reach = size * (4 + 5 * rng.float());
      ctx.globalAlpha *= 0.55;
      ctx.beginPath();
      for (const [dx, dy] of [
        [reach, size * 0.28],
        [size * 0.28, reach],
      ] as const) {
        ctx.ellipse(x, y, dx, dy, 0, 0, Math.PI * 2);
        ctx.closePath();
      }
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}
