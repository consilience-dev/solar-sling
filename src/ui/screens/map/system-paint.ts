import type { ArchetypeId, RegionId } from '@/contracts';
import { regionPalette } from './galaxy-paint';
import { makeNoise, smooth } from './noise';

/**
 * Paints one small picture per kind of system, pixel by pixel, in the manner of gouache: a few flat
 * tones with ragged edges, bold bands, craters and a lit rim. The marks on the chart and the picture
 * on the menu are the same painting, the second one with its region's clouds behind it.
 */

const TUNING = {
  seed: 77,
  /** Tones between dark and light on a painted ball. More looks smoother and less painted. */
  tones: 5,
  /** How far the brush pushes a tone's edge. */
  ragged: 0.2,
  /** Softness of an outline, in pixels. */
  edge: 1.1,
  /** Dark outline round solid things, in picture units. */
  outline: 0.05,
  /** Height of the brushed lower edge of a picture, as a share of its half height. */
  brushedEdge: 0.17,
  /** Room around the painting in a picture, against a mark that fills its square. */
  sceneZoom: 1.12,
  /** Size of the roadside stand, against the drawing's own units. */
  standSize: 0.8,
};

type Rgb = readonly [number, number, number];
/** Dark to light. */
type Ramp = readonly Rgb[];
type Vec = readonly [number, number];

const rgb = (hex: string): Rgb => {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
const ramp = (...hex: string[]): Ramp => hex.map(rgb);

const { noise, fbm } = makeNoise(TUNING.seed);

/** The pixel being painted. Its colour is already multiplied by its alpha. */
class Brush {
  r = 0;
  g = 0;
  b = 0;
  a = 0;
  /** Cover by solid things, without their glow. */
  solid = 0;
  x = 0;
  y = 0;
  /** One pixel, in picture units. */
  px = 0.01;

  start(x: number, y: number): void {
    this.x = x;
    this.y = y;
    this.r = this.g = this.b = this.a = this.solid = 0;
  }
  over(c: Rgb, alpha: number): void {
    if (alpha <= 0) return;
    const k = Math.min(alpha, 1);
    this.r = c[0] * k + this.r * (1 - k);
    this.g = c[1] * k + this.g * (1 - k);
    this.b = c[2] * k + this.b * (1 - k);
    this.a = k + this.a * (1 - k);
    this.solid = k + this.solid * (1 - k);
  }
  /** Light: brightens what is there, and shows on its own where nothing is. */
  glow(c: Rgb, strength: number): void {
    if (strength <= 0) return;
    const k = Math.min(strength, 1);
    this.r += (1 - this.r) * c[0] * k;
    this.g += (1 - this.g) * c[1] * k;
    this.b += (1 - this.b) * c[2] * k;
    this.a += (1 - this.a) * k;
  }
  ramp(colours: Ramp, t: number, alpha: number): void {
    if (alpha <= 0) return;
    const at = Math.min(Math.max(t, 0), 1) * (colours.length - 1);
    const i = Math.min(Math.floor(at), colours.length - 2);
    const f = at - i;
    const [a, b] = [colours[i]!, colours[i + 1]!];
    this.over(
      [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f],
      alpha,
    );
  }
}

/** Flat tones with soft, uneven borders. */
function toned(t: number): number {
  const n = t * TUNING.tones;
  const step = Math.floor(n);
  return (step + smooth(0.3, 0.7, n - step)) / TUNING.tones;
}

interface Ball {
  at: Vec;
  r: number;
  paint: Ramp;
  /** Direction towards its light, on the page. */
  light?: Vec;
  /** Stripes from pole to pole, and how strong they are. */
  bands?: number;
  contrast?: number;
  tilt?: number;
  /** Craters as [x, y, size] on the disc. */
  craters?: readonly (readonly [number, number, number])[];
  rim?: Rgb;
  seed?: number;
}

const CRATERS = [
  [-0.35, -0.3, 0.24],
  [0.28, 0.12, 0.3],
  [-0.2, 0.48, 0.2],
  [0.42, -0.45, 0.15],
  [-0.68, 0.14, 0.14],
  [0.12, 0.72, 0.11],
  [0.02, -0.7, 0.12],
] as const;
const RIM = rgb('#fff1cf');

/** A planet: a chunky ball in flat tones, with a bright rim towards its light. */
function ball(b: Brush, o: Ball): void {
  const dx = (b.x - o.at[0]) / o.r;
  const dy = (b.y - o.at[1]) / o.r;
  const d = Math.hypot(dx, dy);
  const soft = (b.px * TUNING.edge) / o.r;
  const cover = 1 - smooth(1 - soft, 1 + soft, d);
  if (cover <= 0) return;
  const seed = o.seed ?? 0;
  const z = Math.sqrt(Math.max(1 - d * d, 0));
  const [lx, ly] = o.light ?? [-0.6, -0.55];
  const facing = dx * lx + dy * ly + z * Math.sqrt(Math.max(1 - lx * lx - ly * ly, 0));
  const tilt = o.tilt ?? -0.35;
  const along = dx * Math.cos(tilt) + dy * Math.sin(tilt);
  // Latitude lines bulge towards us, so stripes wrap the ball.
  const across = dy * Math.cos(tilt) - dx * Math.sin(tilt) + (1 - z) * 0.16;
  const stroke = noise(along * 2.2 + seed * 7 + 40, across * 13 + seed * 3 + 40) - 0.5;
  let t = 0.16 + 0.74 * smooth(-0.35, 0.95, facing) + stroke * TUNING.ragged;
  if (o.bands) {
    const wave = fbm(along * 1.7 + seed + 20, across * 3 + 20) - 0.5;
    const stripe = noise(across * o.bands + wave * 2.6 + seed * 11 + 90, along * 0.5 + 90) - 0.5;
    t += stripe * (o.contrast ?? 0.7) * smooth(-0.5, 0.5, facing);
  } else {
    t += (fbm(dx * 2.6 + seed + 50, dy * 2.6 + 50) - 0.5) * 0.4;
  }
  for (const [cx, cy, size] of o.craters ?? []) {
    const ex = dx - cx;
    const ey = dy - cy;
    const e = Math.hypot(ex, ey) / size + (noise(dx * 9 + 5, dy * 9 + 5) - 0.5) * 0.3;
    if (e > 1.5) continue;
    t -= 0.34 * (1 - smooth(0.75, 0.95, e));
    // The far lip catches the light.
    t +=
      0.42 *
      smooth(0.7, 0.95, e) *
      (1 - smooth(1.05, 1.35, e)) *
      smooth(0, 1, -(ex * lx + ey * ly) / size + 0.4);
  }
  b.ramp(o.paint, toned(t), cover);
  const edge = smooth(0.8, 0.93, d);
  b.over(o.rim ?? RIM, cover * edge * smooth(0.25, 0.75, dx * lx + dy * ly) * 0.85);
  // A thin cold edge on the night side keeps the ball off the dark.
  b.over(o.paint[Math.min(2, o.paint.length - 1)]!, cover * smooth(0.9, 0.98, d) * 0.5);
}

interface Sun {
  at: Vec;
  r: number;
  paint: Ramp;
  /** Reach of the glow, in radii. */
  halo?: number;
  /** How far tongues of fire stand out, in radii. */
  flames?: number;
  spots?: number;
  /** Length of the four-point glint, in radii. */
  glint?: number;
  /** Size of the churning cells: large for giants. */
  cells?: number;
  seed?: number;
}

function sun(b: Brush, o: Sun): void {
  const dx = (b.x - o.at[0]) / o.r;
  const dy = (b.y - o.at[1]) / o.r;
  const d = Math.hypot(dx, dy);
  const halo = o.halo ?? 1.7;
  const seed = o.seed ?? 0;
  const [warm, light] = [o.paint[1]!, o.paint[o.paint.length - 1]!];
  const ux = d > 0 ? dx / d : 0;
  const uy = d > 0 ? dy / d : 0;
  if (d < halo) {
    const licks = fbm(ux * 2.4 + d * 0.7 + seed + 30, uy * 2.4 + 30);
    const fall = 1 - smooth(0.8, halo, d + (licks - 0.5) * 0.7);
    b.glow(warm, (Math.floor(fall * 4 + licks * 0.9) / 4) * 0.42 + fall * fall * 0.32);
  }
  if (o.glint) {
    const reach = o.glint;
    const ray = (along: number, wide: number) => {
      const left = 1 - Math.abs(along) / reach;
      return left > 0 ? left ** 1.3 * (1 - smooth(0, 0.03 + 0.17 * left, Math.abs(wide))) : 0;
    };
    b.glow(light, Math.max(ray(dx, dy), ray(dy, dx)) * 0.95);
  }
  const reach = 1 + (o.flames ?? 0.03) * (noise(ux * 4 + seed + 70, uy * 4 + 70) - 0.35) * 2;
  const soft = (b.px * TUNING.edge) / o.r;
  const cover = 1 - smooth(reach - soft, reach + soft, d);
  if (cover <= 0) return;
  const z = Math.sqrt(Math.max(1 - (d / reach) ** 2, 0));
  const cells = o.cells ?? 3;
  const wx = fbm(dx * cells * 0.7 + seed + 11, dy * cells * 0.7 + 11) - 0.5;
  const swirl = fbm(dx * cells + wx * 4 + 60, dy * cells - wx * 4 + 60 + seed);
  let t = 0.2 + 0.68 * z ** 0.75 + (swirl - 0.5) * 0.85;
  if (o.spots) {
    const spot = smooth(0.62, 0.72, noise(dx * 3.4 + seed + 15, dy * 4.6 + 15));
    t -= spot * o.spots * smooth(0.2, 0.7, z);
  }
  b.ramp(o.paint, toned(t), cover);
  b.over(light, cover * smooth(0.86, 0.95, d / reach) * smooth(0.35, 0.65, swirl + 0.1) * 0.75);
}

interface Disk {
  at: Vec;
  r: number;
  inner: number;
  /** Height against width as seen by us. */
  flat: number;
  turn?: number;
  /** Outside to inside. */
  paint: Ramp;
  gaps?: number;
}

/** Streaks around a centre. `side` paints only the far (-1) or near (1) half. */
function disk(b: Brush, o: Disk, side = 0, alpha = 1): void {
  const turn = o.turn ?? 0;
  const px = b.x - o.at[0];
  const py = b.y - o.at[1];
  const dx = (px * Math.cos(turn) + py * Math.sin(turn)) / o.r;
  const dy = (py * Math.cos(turn) - px * Math.sin(turn)) / (o.r * o.flat);
  if (side * dy < 0) return;
  const d = Math.hypot(dx, dy);
  if (d > 1.1 || d < o.inner * 0.8) return;
  const angle = Math.atan2(dy, dx);
  const streak = noise(d * 15 + 30, Math.cos(angle) * 1.8 + 30 + Math.sin(angle)) - 0.5;
  const s = (d - o.inner) / (1 - o.inner);
  const cover = smooth(0, 0.1, s + streak * 0.08) * (1 - smooth(0.82, 1, s + streak * 0.35));
  let t = 1 - s * 0.85 + streak * 0.7;
  if (o.gaps) t -= smooth(0.35, 0.8, Math.sin(d * o.gaps)) * 0.55;
  // The side turning towards us is brighter.
  t += -dx * 0.16;
  b.ramp(o.paint, toned(t), cover * alpha);
}

interface Hole {
  at: Vec;
  r: number;
  paint: Ramp;
  size?: number;
  flat?: number;
  turn?: number;
}
const VOID = rgb('#04030f');

/** A black hole: the far side of its disk is bent up over the top of the shadow. */
function hole(b: Brush, o: Hole): void {
  const plate: Disk = {
    at: o.at,
    r: o.r * (o.size ?? 3),
    inner: 0.42,
    flat: o.flat ?? 0.24,
    turn: o.turn ?? -0.18,
    paint: o.paint,
  };
  const dx = (b.x - o.at[0]) / o.r;
  const dy = (b.y - o.at[1]) / o.r;
  const d = Math.hypot(dx, dy);
  const light = o.paint[o.paint.length - 1]!;
  b.glow(o.paint[1]!, (1 - smooth(0.9, 2.7, d)) * 0.42);
  disk(b, plate, -1);
  const soft = (b.px * TUNING.edge) / o.r;
  const streak = noise(d * 11 + 10, Math.atan2(dy, dx) * 1.3 + 10) - 0.5;
  // The bent light: a thick arch above and a thin one below.
  const thick = 1.32 + 0.3 * smooth(0.5, -0.7, dy / Math.max(d, 0.01));
  const arch =
    smooth(1 - soft, 1.04, d) * (1 - smooth(thick - 0.12, thick + 0.06, d + streak * 0.12));
  b.ramp(o.paint, toned(1.05 - (d - 1) * 1.1 + streak * 0.5), arch);
  b.over(VOID, 1 - smooth(1 - soft, 1 + soft, d));
  b.over(light, (1 - smooth(0.035, 0.035 + soft * 1.6, Math.abs(d - 1.05))) * 0.95);
  disk(b, plate, 1);
}

/** Two opposite cones of light. */
function beams(b: Brush, at: Vec, turn: number, length: number, wide: number, c: Rgb): void {
  const px = b.x - at[0];
  const py = b.y - at[1];
  const along = Math.abs(px * Math.cos(turn) + py * Math.sin(turn)) / length;
  const across = Math.abs(py * Math.cos(turn) - px * Math.sin(turn));
  if (along > 1.1) return;
  const knots = noise(along * 9 + 20, across * 14 + 20);
  const w = wide * (0.12 + along);
  const cone = 1 - smooth(w * 0.55, w, across + (knots - 0.5) * w * 0.5);
  b.glow(c, cone * (1 - smooth(0.55, 1.05, along + (knots - 0.5) * 0.3)) * (0.6 + 0.5 * knots));
  b.glow([1, 1, 1], (1 - smooth(0, w * 0.4, across)) * (1 - smooth(0.1, 0.9, along)) * 0.9);
}

/** Torn, glowing shell of a dead star. */
function shell(b: Brush, r: number, out: Ramp, inside: Ramp): void {
  const angle = Math.atan2(b.y, b.x);
  const [ux, uy] = [Math.cos(angle), Math.sin(angle)];
  const lump = fbm(ux * 1.7 + 25, uy * 1.7 + 25) - 0.5;
  const d = Math.hypot(b.x, b.y) / (r * (1 + lump * 0.42));
  if (d > 1.25) return;
  const warp = fbm(b.x * 3 + 7, b.y * 3 + 7) - 0.5;
  const thread = 1 - Math.abs(fbm(b.x * 3.6 + warp * 3 + 90, b.y * 3.6 - warp * 3 + 90) * 2 - 1);
  const wall = smooth(0.4, 0.9, d) * (1 - smooth(0.96, 1.12, d + warp * 0.3));
  const inner = smooth(0.06, 0.4, d) * (1 - smooth(0.6, 0.95, d));
  b.ramp(inside, toned(thread * 1.5 - 0.62), inner * smooth(0.45, 0.85, thread));
  b.ramp(
    out,
    toned(thread * 1.5 - 0.55 + wall * 0.15),
    wall * smooth(0.3, 0.7, thread + wall * 0.2),
  );
}

/** Lumps of rock around a centre. */
function rocks(b: Brush, at: Vec, r: number, flat: number, count: number, paint: Ramp, side = 0) {
  for (let i = 0; i < count; i++) {
    const a = ((i + noise(i * 3.7, 9.3) * 0.8) / count) * Math.PI * 2;
    const y = Math.sin(a);
    if (side * y < 0) continue;
    const far = r * (0.86 + 0.28 * noise(i * 5.3, 4.1));
    ball(b, {
      at: [at[0] + Math.cos(a) * far, at[1] + y * far * flat + Math.cos(a) * far * -0.2],
      r: r * (0.09 + 0.09 * noise(i * 2.9, 7.7)) * (1 + y * 0.25),
      paint,
      seed: i,
    });
  }
}

const box = (x: number, y: number, w: number, h: number, round: number) =>
  Math.hypot(Math.max(Math.abs(x) - w + round, 0), Math.max(Math.abs(y) - h + round, 0)) - round;

/** A roadside stand on a moon: striped awning, warm window, neon star. */
function stand(b: Brush): void {
  ball(b, { at: [0, 0.52], r: 0.46, paint: PAINT.moon, craters: CRATERS, light: [-0.4, -0.7] });
  const size = TUNING.standSize;
  const px = b.px / size;
  const fill = (dist: number, c: Rgb, alpha = 1) =>
    b.over(c, (1 - smooth(-px, px * TUNING.edge, dist)) * alpha);
  const x = b.x / size;
  const y = b.y / size + 0.17;
  const worn = (noise(x * 5 + 20, y * 19 + 20) - 0.5) * 0.24;
  const shade = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];
  const lit = 1 + worn - smooth(-0.1, 0.6, x) * 0.34;
  fill(box(x, y + 0.5, 0.022, 0.24, 0.01), rgb('#d7c8ff'));
  fill(box(x, y - 0.02, 0.52, 0.3, 0.05), shade(rgb('#c8543c'), lit));
  fill(box(x, y - 0.26, 0.54, 0.05, 0.02), shade(rgb('#7c2436'), lit));
  b.glow(rgb('#ffb54a'), (1 - smooth(0, 0.3, box(x, y - 0.07, 0.34, 0.1, 0.03))) * 0.45);
  fill(box(x, y - 0.07, 0.36, 0.12, 0.03), shade(rgb('#ffd774'), 1 + worn));
  for (const [hx, tone] of [
    [-0.17, '#3f9a5c'],
    [0.13, '#6b4fb8'],
  ] as const) {
    const head = Math.hypot((x - hx) / 0.09, (y - 0.12) / 0.12) - 1;
    fill(head * 0.09, y < 0.19 ? rgb(tone) : rgb('#ffd774'), y < 0.19 ? 1 : 0);
  }
  // Awning with a scalloped edge, wider at the bottom.
  const flare = 0.52 + (y + 0.32) * 0.42;
  const stripe = Math.floor((x / flare) * 4 + 100);
  const hem = -0.06 + 0.05 * Math.sqrt(Math.max(1 - ((((x / flare) * 8 + 200) % 2) - 1) ** 2, 0));
  const awning = Math.max(Math.abs(x) - flare, -0.36 - y, y - hem);
  fill(awning, shade(rgb(stripe % 2 ? '#fff0d2' : '#e8433f'), lit));
  const starAngle = Math.atan2(x, -(y + 0.72));
  const point = 0.15 / (1 + 0.62 * (1 - Math.abs(Math.cos(starAngle * 2.5))) * 1.7);
  const glow = Math.hypot(x, y + 0.72);
  b.glow(rgb('#ff9a3d'), (1 - smooth(0.05, 0.36, glow)) * 0.75);
  fill(glow - point * 1.25, rgb('#ffe487'));
}

const PAINT = {
  yellow: ramp('#b93412', '#f0801c', '#ffb52e', '#ffd95c', '#fff6c2'),
  orange: ramp('#7d1a22', '#d9481f', '#ff8330', '#ffb850', '#ffeab0'),
  ember: ramp('#430a1e', '#9c1c24', '#dd3f22', '#ff7a33', '#ffcf78'),
  blue: ramp('#1b36a8', '#3672ee', '#6db1ff', '#b8deff', '#ffffff'),
  white: ramp('#5a86e0', '#a8ccff', '#dcecff', '#ffffff', '#ffffff'),
  jupiter: ramp('#3d0a24', '#9a1f2c', '#e2502a', '#ff9838', '#ffd873'),
  dusk: ramp('#1d0a26', '#4a1a45', '#863458', '#bd5f62', '#e79a78'),
  sea: ramp('#0b1450', '#16399f', '#217fdc', '#5cc3f5', '#d2fbff'),
  moon: ramp('#221a4a', '#453b83', '#7a6cb8', '#aca3dd', '#e9e2ff'),
  rust: ramp('#2a0a26', '#6b1c33', '#a8433a', '#d97d51', '#ffc58c'),
  moss: ramp('#0a2230', '#14514a', '#3a8a55', '#8fbf5c', '#e6eb9c'),
  dust: ramp('#3a1238', '#8a2c50', '#d2604a', '#ffa956', '#ffeeb5'),
  hot: ramp('#6a1630', '#c93c22', '#ff8a2c', '#ffcf66', '#fffbe6'),
  violet: ramp('#2c1470', '#5c36cc', '#9a72ff', '#d5bcff', '#ffffff'),
  gold: ramp('#7a2a12', '#d9731a', '#ffb52e', '#ffe07a', '#fffdf0'),
  pink: ramp('#4a0f52', '#a8287e', '#f0568e', '#ff9ab0', '#fff0dc'),
  mint: ramp('#083a5a', '#0f7d92', '#2fc4b8', '#9df5d8', '#ffffff'),
};

/** The gap a ship flies through a star cluster: its height at `x`. */
export const clusterLane = (x: number): number => 0.16 * Math.sin(2.6 * x) - 0.3 * x;

const stars = Array.from({ length: 12 }, (_, i) => {
  const a = i * 2.4;
  const far = Math.sqrt(i / 12) * 0.86;
  const x = Math.cos(a) * far;
  const y = Math.sin(a) * far;
  const side = i % 2 === 0 ? 1 : -1;
  const off = Math.abs(y - clusterLane(x)) * 0.5;
  return {
    at: [x, clusterLane(x) + side * (0.36 + off)] as const,
    r: 0.1 + 0.15 * noise(i * 3.1 + 0.5, 2.5) ** 1.6 + (i === 0 ? 0.08 : 0),
    paint: [PAINT.yellow, PAINT.blue, PAINT.white, PAINT.orange][i % 4]!,
    seed: i,
  };
});

const PICTURES: Record<ArchetypeId, (b: Brush) => void> = {
  sunlike(b) {
    sun(b, { at: [-0.12, -0.1], r: 0.56, paint: PAINT.yellow, flames: 0.07 });
    ball(b, { at: [0.6, 0.52], r: 0.27, paint: PAINT.sea, bands: 4, light: [-0.68, -0.6] });
  },
  redDwarf(b) {
    sun(b, { at: [0.36, -0.36], r: 0.38, paint: PAINT.ember, spots: 0.6, flames: 0.22, seed: 3 });
    ball(b, {
      at: [-0.32, 0.3],
      r: 0.5,
      paint: PAINT.rust,
      craters: CRATERS,
      light: [0.66, -0.6],
      seed: 2,
    });
  },
  hotJupiter(b) {
    sun(b, { at: [0.6, -0.58], r: 0.19, paint: PAINT.white, halo: 2.1, glint: 2.1 });
    ball(b, {
      at: [-0.1, 0.1],
      r: 0.8,
      paint: PAINT.jupiter,
      bands: 7,
      contrast: 1,
      light: [0.6, -0.55],
    });
  },
  brownDwarf(b) {
    ball(b, { at: [-0.06, 0.04], r: 0.7, paint: PAINT.dusk, bands: 5, contrast: 0.9, tilt: 0.3 });
    ball(b, {
      at: [0.68, -0.58],
      r: 0.2,
      paint: PAINT.moon,
      craters: CRATERS.slice(0, 3),
      seed: 5,
    });
  },
  binary(b) {
    sun(b, { at: [0.56, -0.4], r: 0.37, paint: PAINT.blue, seed: 4 });
    sun(b, { at: [-0.52, 0.3], r: 0.43, paint: PAINT.orange, flames: 0.07 });
  },
  triple(b) {
    sun(b, { at: [0.72, -0.5], r: 0.24, paint: PAINT.ember, seed: 6 });
    sun(b, { at: [0.22, 0.48], r: 0.31, paint: PAINT.white, seed: 4 });
    sun(b, { at: [-0.64, -0.08], r: 0.38, paint: PAINT.yellow, flames: 0.06 });
  },
  redGiant(b) {
    sun(b, {
      at: [0, 0],
      r: 0.86,
      paint: PAINT.ember,
      cells: 1.7,
      halo: 1.16,
      flames: 0.07,
      seed: 8,
    });
    ball(b, { at: [0.36, 0.42], r: 0.13, paint: PAINT.moss, light: [-0.6, -0.7] });
  },
  blueGiant(b) {
    sun(b, {
      at: [0, 0],
      r: 0.52,
      paint: PAINT.blue,
      halo: 1.9,
      glint: 1.95,
      flames: 0.09,
      cells: 2.2,
    });
  },
  whiteDwarf(b) {
    const at = [0, 0] as const;
    rocks(b, at, 0.8, 0.44, 10, PAINT.rust, -1);
    sun(b, { at, r: 0.26, paint: PAINT.white, halo: 2.6, glint: 3.6 });
    rocks(b, at, 0.8, 0.44, 10, PAINT.rust, 1);
  },
  protoDisk(b) {
    const plate = {
      at: [0, 0] as const,
      r: 1,
      inner: 0.2,
      flat: 0.46,
      turn: -0.35,
      paint: PAINT.dust,
      gaps: 15,
    };
    disk(b, plate);
    sun(b, { at: [0, 0], r: 0.17, paint: PAINT.yellow, halo: 2.4 });
  },
  supernovaRemnant(b) {
    shell(b, 0.88, PAINT.pink, PAINT.mint);
    sun(b, { at: [0, 0], r: 0.075, paint: PAINT.white, halo: 3, glint: 4 });
  },
  pulsar(b) {
    beams(b, [0, 0], -1.05, 1, 0.3, rgb('#8fd0ff'));
    ball(b, { at: [0, 0], r: 0.32, paint: PAINT.blue, bands: 5, contrast: 0.5, tilt: 0.5 });
  },
  blackHole(b) {
    hole(b, { at: [0, 0], r: 0.36, paint: PAINT.hot });
  },
  xrayBinary(b) {
    sun(b, { at: [-0.46, 0.2], r: 0.5, paint: PAINT.blue, flames: 0.04, halo: 1.4 });
    // Gas pulled off the big star curls into the small one.
    const s = Math.min(Math.max((b.x + 0.1) / 0.62, 0), 1);
    const line = 0.1 - 0.5 * s + 0.12 * Math.sin(s * Math.PI);
    const wide = 0.17 * (1 - s) + 0.05;
    const wisp = noise(b.x * 4 + 10, (b.y - line) * 22 + 10);
    const gas =
      (1 - smooth(wide * 0.6, wide, Math.abs(b.y - line) + wisp * 0.05)) * smooth(0, 0.08, s);
    b.ramp(PAINT.violet, toned(0.45 + wisp * 0.6), s < 1 ? gas : 0);
    beams(b, [0.52, -0.38], -1.95, 0.62, 0.13, rgb('#c79bff'));
    hole(b, {
      at: [0.52, -0.38],
      r: 0.13,
      paint: PAINT.violet,
      size: 3.4,
      flat: 0.32,
      turn: -0.38,
    });
  },
  binaryBlackHole(b) {
    hole(b, { at: [0.58, -0.42], r: 0.17, paint: PAINT.violet, size: 2.7, turn: -0.4 });
    hole(b, { at: [-0.54, 0.32], r: 0.2, paint: PAINT.hot, size: 2.4, turn: -0.4 });
  },
  cluster(b) {
    b.glow(rgb('#5a6cff'), (1 - smooth(0.1, 1, Math.hypot(b.x, b.y))) * 0.4);
    for (const s of stars) sun(b, { ...s, halo: 1.9, glint: s.r > 0.13 ? 2.4 : 0 });
  },
  outpost: stand,
  sgrA(b) {
    beams(b, [0, 0], -1.75, 1, 0.12, rgb('#b48cff'));
    hole(b, { at: [0, 0.02], r: 0.38, paint: PAINT.gold, size: 2.6, flat: 0.3 });
  },
};

/** Clouds and stars of a region, for behind a system. */
function backdrop(b: Brush, paint: Ramp, seed: number): void {
  const { x, y } = b;
  const wx = fbm(x * 1.1 + seed, y * 1.1 + 13) - 0.5;
  const wy = fbm(x * 1.1 + 47, y * 1.1 + seed) - 0.5;
  // Ribbons run up and to the right, between stretches of open space.
  const u = x * 0.8 - y * 0.5;
  const v = y * 1.5 + x * 0.9;
  const body = noise(u * 0.9 + wx * 1.6 + seed, v * 0.85 + wy * 1.6 + 71);
  const strand = fbm(u * 1.1 + wx * 2.2 + 33, v * 3.4 + wy * 4 + seed);
  const cloud = smooth(0.38, 0.78, body + (strand - 0.5) * 0.35);
  b.over(paint[0]!, 1);
  b.over(paint[1]!, 0.3 + 0.7 * smooth(0.2, 0.6, body));
  b.ramp(paint.slice(1), toned(cloud * (0.25 + strand * 0.95)) * 0.92, cloud);
  const crest = 1 - Math.abs(strand - 0.52) * 22;
  b.glow(paint[4]!, smooth(0.1, 1, crest) * smooth(0.45, 0.95, cloud) * 0.5);
  // One star per cell, most of them too faint to see.
  const [cx, cy] = [Math.floor(x * 9), Math.floor(y * 9)];
  const luck = noise(cx + 100, cy + 100);
  const sx = (cx + 0.2 + 0.6 * noise(cx + 160, cy + 60)) / 9 - x;
  const sy = (cy + 0.2 + 0.6 * noise(cx + 60, cy + 160)) / 9 - y;
  const size = luck > 0.93 ? 0.026 : 0.011;
  b.glow(
    [1, 0.97, 0.9],
    smooth(0.45, 1, luck) * (1 - smooth(size * 0.4, size, Math.hypot(sx, sy))),
  );
}

export interface Sketch {
  width: number;
  height: number;
  /** Fills row `j` of an RGBA image. */
  row(j: number, out: Uint8ClampedArray): void;
  /** Last touches, once every row is there. */
  finish(out: Uint8ClampedArray): void;
}

const INK = [22, 11, 50] as const;

function sketch(width: number, height: number, zoom: number, paint: (b: Brush) => void): Sketch {
  const b = new Brush();
  const unit = height / 2 / zoom;
  b.px = 1 / unit;
  const solid = new Float32Array(width * height);
  return {
    width,
    height,
    row(j, out) {
      for (let i = 0; i < width; i++) {
        b.start((i + 0.5 - width / 2) / unit, (j + 0.5 - height / 2) / unit);
        paint(b);
        const p = (j * width + i) * 4;
        const k = b.a > 0 ? 255 / b.a : 0;
        out[p] = b.r * k;
        out[p + 1] = b.g * k;
        out[p + 2] = b.b * k;
        out[p + 3] = b.a * 255;
        solid[j * width + i] = b.solid;
      }
    },
    // Inks the outline: everything close to a solid thing that is not solid itself.
    finish(out) {
      const reach = TUNING.outline * unit;
      const n = Math.ceil(reach);
      for (let j = 0; j < height; j++) {
        for (let i = 0; i < width; i++) {
          const own = solid[j * width + i]!;
          if (own > 0.99) continue;
          let near = 0;
          for (let y = Math.max(j - n, 0); y <= Math.min(j + n, height - 1); y++) {
            for (let x = Math.max(i - n, 0); x <= Math.min(i + n, width - 1); x++) {
              const s = solid[y * width + x]!;
              if (s <= near) continue;
              const fit = Math.min(Math.max(reach + 0.5 - Math.hypot(x - i, y - j), 0), 1);
              near = Math.max(near, s * fit);
            }
          }
          const ink = near * (1 - own);
          if (ink <= 0) continue;
          const p = (j * width + i) * 4;
          const under = (out[p + 3]! / 255) * (1 - ink);
          const a = ink + under;
          for (let c = 0; c < 3; c++) out[p + c] = (INK[c]! * ink + out[p + c]! * under) / a;
          out[p + 3] = a * 255;
        }
      }
    },
  };
}

/** A system on its own, for the chart. */
export const markSketch = (id: ArchetypeId, size: number): Sketch =>
  sketch(size, size, 1.02, PICTURES[id]);

/** A system in front of its region's clouds, with a brushed lower edge. */
export function sceneSketch(
  id: ArchetypeId,
  region: RegionId,
  width: number,
  height: number,
): Sketch {
  const paint = regionPalette(region).map(rgb);
  const seed = Object.keys(PICTURES).indexOf(id) * 5.3 + 10;
  const zoom = TUNING.sceneZoom;
  return sketch(width, height, zoom, (b) => {
    backdrop(b, paint, seed);
    // A pool of dark behind the system lifts it off the clouds.
    b.over(paint[0]!, (1 - smooth(0.5, 1.7, Math.hypot(b.x * 0.8, b.y))) * 0.62);
    b.solid = 0;
    PICTURES[id](b);
    // Strokes run along the edge, so it breaks into long streaks.
    const hair = noise(b.x * 2.2 + 5, b.y * 30 + 5) * 0.7 + noise(b.x * 1.3 + 40, 5) * 0.7;
    const end = zoom - TUNING.brushedEdge * hair * 1.4;
    const keep = 1 - smooth(end - 0.03, end, b.y);
    b.r *= keep;
    b.g *= keep;
    b.b *= keep;
    b.a *= keep;
    b.solid *= keep;
  });
}

/** The menu's paper: fibres, worn patches, and a wash of the region's colour rising from the foot. */
export function paperSketch(region: RegionId, width: number, height: number): Sketch {
  const wash = rgb(regionPalette(region)[2]!);
  const [light, worn] = [rgb('#f6ecd6'), rgb('#e6d4ae')];
  return sketch(width, height, 1, (b) => {
    const patch = fbm(b.x * 2.2 + 60, b.y * 2.2 + 60);
    const fibre = noise(b.x * 7 + 30, b.y * 60 + 30);
    b.over(light, 1);
    b.over(worn, smooth(0.5, 0.8, patch * 0.75 + fibre * 0.3) * 0.7);
    const stroke = noise(b.x * 1.6 + 5, (b.y + b.x * 0.12) * 24 + 5) - 0.5;
    b.over(wash, toned(smooth(0.55, 1.05, b.y + stroke * 0.22 + (patch - 0.5) * 0.3)) * 0.5);
  });
}

/** Whether something solid is painted there, as opposed to light, gas or open sky. */
export function isSolid(id: ArchetypeId, x: number, y: number): boolean {
  const b = new Brush();
  b.px = 0.01;
  b.start(x, y);
  PICTURES[id](b);
  return b.solid > 0.5;
}
