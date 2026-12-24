import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  GLSL3,
  Mesh,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import type { RenderContext } from '../core/types';
import trimFrag from './glsl/trim.frag.glsl?raw';
import trimVert from './glsl/trim.vert.glsl?raw';
import { NOSE } from './hud';

type P2 = readonly [number, number];
type P3 = readonly [number, number, number];

/**
 * Parts that tell the round saucer's sides apart, each with one job: a warm roof with a tall fin, a flat belly
 * with one bright stripe, a prow with two white lights, an engine block, red on the left, green on the right. Arrow
 * heads on roof and belly point to the nose, so that forward can be read from any side.
 * In the ship's own axes: +y up through the dome, -z forward, +x right, and the rim has radius 1.
 */
const TUNING = {
  round: 56,
  /** Lies just over the ship's own deck. Radius and height. */
  deck: { inner: [0.59, 0.219], band: [0.72, 0.165], outer: [0.855, 0.12], rim: [0.95, 0.092] },
  collar: { from: [0.6, 0.225], top: [0.565, 0.285], glow: 1.5 },
  prow: {
    /** Distance forward, half width, top and bottom, from the rim to the blunt tip. */
    cuts: [
      [0.72, 0.6, 0.17, -0.12],
      [1.12, 0.4, 0.13, -0.09],
      [1.36, 0.27, 0.09, -0.06],
      [1.52, 0.16, 0.05, -0.03],
    ],
    lamp: { x: 0.2, y: 0.05, z: 1.4, size: 0.1, glow: 5 },
  },
  engine: {
    /** Distance back, half width, top and bottom. */
    cuts: [
      [0.62, 0.52, 0.2, -0.16],
      [1.3, 0.5, 0.19, -0.17],
      [1.36, 0.45, 0.15, -0.13],
    ],
    /** The lit opening lies inside the end of the block. */
    mouth: { z: 1.365, x: 0.38, top: 0.105, bottom: -0.085 },
    idle: 1.7,
    full: 6,
  },
  fin: {
    /** Distance back and height of the corners: front foot, front head, back head, back foot. */
    corners: [
      [0.4, 0.2],
      [0.98, 1.02],
      [1.34, 1.02],
      [1.18, 0.16],
    ],
    thick: 0.055,
    /** The top of the fin is a warm lamp. */
    lamp: 0.24,
    glow: 2,
  },
  belly: {
    /** Radius and height from the ship's own hull in to the flat plate. */
    skirt: [
      [0.86, -0.1],
      [0.64, -0.31],
    ],
    /** The lamp of the dodge is a ring round the plate. The stripe is always lit. */
    lamp: { inner: 0.5, outer: 0.6, ring: 2.4 },
    stripe: { half: 0.06, from: 0.46, to: -0.3, glow: 1.5 },
  },
  /** Arrow heads: half width, length from tip to tail, thickness of the line, and how far they lie over the paint. */
  arrows: {
    over: 0.012,
    /** On the deck, to both sides of the dome. */
    deck: { x: 0.79, at: [-0.32, 0, 0.32], half: 0.085, long: 0.2, line: 0.1 },
    prow: { at: [-0.92], half: 0.3, long: 0.24, line: 0.11 },
    block: { x: 0.29, at: [0.98], half: 0.13, long: 0.24, line: 0.1 },
    belly: { at: [-0.24], half: 0.34, long: 0.44, line: 0.2 },
  },
  side: { from: 52, to: 128, radius: 1.0, y: 0.03, size: 0.075, glow: 2.6 },
};

const CREAM = new Color('#e9d3ac');
const RED = new Color('#c22f2a');
const SLATE = new Color('#2b2f52');
const BELLY = new Color('#1c1a4a');
const WARM = new Color(1, 0.52, 0.16);
const COOL = new Color(0.25, 0.75, 1);
const WHITE = new Color(1, 0.97, 0.9);
const PORT = new Color(1, 0.09, 0.12);
const STARBOARD = new Color(0.1, 1, 0.42);
const FIRE = new Color(0.12, 0.4, 1);

/** Lamps that change in flight. */
export const Lamp = { Always: 0, Engine: 1, Belly: 2 } as const;
export interface Paint {
  color: Color;
  glow?: number;
  lamp?: number;
}

/** Flat-shaded triangles in one list, so that all parts are one draw call. */
export class Facets {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly paint: number[] = [];
  private readonly glow: number[] = [];
  private readonly n = new Vector3();
  private readonly e = new Vector3();

  /** `out` is a direction that the outside faces, so that nobody has to think about winding. */
  tri(a: P3, b: P3, c: P3, out: P3, { color, glow = 0, lamp = Lamp.Always }: Paint): void {
    const { n, e } = this;
    n.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    n.cross(e.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]));
    if (n.lengthSq() < 1e-12) return;
    n.normalize();
    const turned = n.x * out[0] + n.y * out[1] + n.z * out[2] < 0;
    if (turned) n.negate();
    for (const p of turned ? [a, c, b] : [a, b, c]) {
      this.position.push(...p);
      this.normal.push(n.x, n.y, n.z);
      this.paint.push(color.r, color.g, color.b);
      this.glow.push(glow, lamp);
    }
  }
  quad(a: P3, b: P3, c: P3, d: P3, out: P3, paint: Paint): void {
    this.tri(a, b, c, out, paint);
    this.tri(a, c, d, out, paint);
  }
  /** A band round the ship's axis between two (radius, height) points. */
  band([r0, y0]: P2, [r1, y1]: P2, up: number, paint: Paint): void {
    const { round } = TUNING;
    for (let i = 0; i < round; i++) {
      const at = (r: number, y: number, k: number): P3 => {
        const a = (k / round) * 2 * Math.PI;
        return [r * Math.sin(a), y, r * Math.cos(a)];
      };
      const [x, , z] = at(1, 0, i + 0.5);
      const out: P3 = [0.3 * x, up, 0.3 * z];
      this.quad(at(r0, y0, i), at(r0, y0, i + 1), at(r1, y1, i + 1), at(r1, y1, i), out, paint);
    }
  }
  ball([x, y, z]: P3, size: number, paint: Paint): void {
    const at = (i: number, k: number): P3 => {
      const [phi, a] = [(i / 5) * Math.PI, (k / 8) * 2 * Math.PI];
      const r = size * Math.sin(phi);
      return [x + r * Math.cos(a), y + size * Math.cos(phi), z + r * Math.sin(a)];
    };
    for (let i = 0; i < 5; i++)
      for (let k = 0; k < 8; k++) {
        const [px, py, pz] = at(i + 0.5, k + 0.5);
        const out: P3 = [px - x, py - y, pz - z];
        this.quad(at(i, k), at(i + 1, k), at(i + 1, k + 1), at(i, k + 1), out, paint);
      }
  }
  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.normal, 3));
    g.setAttribute('aPaint', new Float32BufferAttribute(this.paint, 3));
    g.setAttribute('aGlow', new Float32BufferAttribute(this.glow, 2));
    return g;
  }
}

type Cut = readonly number[];

/** A six-sided tube through `cuts`, forward (-1) or back (1) along z. */
function beam(f: Facets, cuts: readonly Cut[], way: number, paints: readonly Paint[]): void {
  const ring = ([z, x, top, bottom]: Cut): P3[] => {
    const [w, t, b, d] = [x!, top!, bottom!, way * z!];
    const mid = (t + b) / 2;
    return [
      ...[[-0.7 * w, t, d] as const, [0.7 * w, t, d] as const, [w, mid, d] as const],
      ...[[0.7 * w, b, d] as const, [-0.7 * w, b, d] as const, [-w, mid, d] as const],
    ];
  };
  for (let i = 0; i + 1 < cuts.length; i++) {
    const [a, b] = [ring(cuts[i]!), ring(cuts[i + 1]!)];
    for (let k = 0; k < 6; k++) {
      const j = (k + 1) % 6;
      const [p, q] = [a[k]!, a[j]!];
      const middle = (cuts[i]![2]! + cuts[i]![3]!) / 2;
      const out: P3 = [p[0] + q[0], (p[1] + q[1] - 2 * middle) * 3, 0];
      f.quad(p, q, b[j]!, b[k]!, out, paints[Math.min(i, paints.length - 1)]!);
    }
  }
  const end = ring(cuts[cuts.length - 1]!);
  for (let k = 1; k < 5; k++)
    f.tri(end[0]!, end[k]!, end[k + 1]!, [0, 0, way], paints[paints.length - 1]!);
}

/** An arrow head that points forward, on a face whose height at (x, z) is `high`. */
function arrow(
  f: Facets,
  x: number,
  z: number,
  { half, long, line }: { half: number; long: number; line: number },
  high: (x: number, z: number) => number,
  up: number,
  paint: Paint,
): void {
  const over = up * TUNING.arrows.over;
  const at = (dx: number, dz: number): P3 => [x + dx, high(x + dx, z + dz) + over, z + dz];
  for (const s of [-1, 1])
    f.quad(
      at(0, -long / 2),
      at(s * half, long / 2 - line),
      at(s * half, long / 2),
      at(0, -long / 2 + line),
      [0, up, 0],
      paint,
    );
}

/** Height of a beam's top or bottom (`side` 2 or 3) this far along it. */
const beamAt = (cuts: readonly Cut[], side: 2 | 3) => (_: number, z: number) => {
  const far = Math.abs(z);
  const i = Math.max(
    1,
    cuts.findIndex((c) => c[0]! >= far),
  );
  const [a, b] = [cuts[i - 1]!, cuts[i]!];
  return a[side]! + ((b[side]! - a[side]!) * (far - a[0]!)) / (b[0]! - a[0]!);
};

export function trimGeometry(): BufferGeometry {
  const f = new Facets();
  const { deck, collar, prow, engine, fin, belly, side, arrows } = TUNING;
  const p2 = (p: readonly number[]) => p as unknown as P2;

  f.band(p2(deck.inner), p2(deck.band), 1, { color: RED });
  f.band(p2(deck.band), p2(deck.outer), 1, { color: CREAM });
  f.band(p2(deck.outer), p2(deck.rim), 1, { color: CREAM });
  f.band(p2(collar.from), p2(collar.top), 1, { color: WARM, glow: collar.glow });

  beam(f, prow.cuts, -1, [{ color: CREAM }, { color: RED }, { color: NOSE, glow: 1.1 }]);
  const { x, y, z, size, glow } = prow.lamp;
  for (const s of [-1, 1]) f.ball([s * x, y, -z], size, { color: WHITE, glow });

  beam(f, engine.cuts, 1, [{ color: SLATE }]);
  const { mouth } = engine;
  const fire = { color: FIRE, glow: 1, lamp: Lamp.Engine };
  const corner = (sx: number, high: number): P3 => [sx * mouth.x, high, mouth.z];
  const { top, bottom } = mouth;
  f.quad(corner(-1, top), corner(1, top), corner(1, bottom), corner(-1, bottom), [0, 0, 1], fire);

  const [a, b, c, d] = fin.corners as unknown as readonly [P2, P2, P2, P2];
  const mix = (p: P2, q: P2, k: number): P2 => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
  const [front, back] = [mix(b, a, fin.lamp), mix(c, d, fin.lamp)];
  const at = ([far, high]: P2, s: number): P3 => [s * fin.thick, high, far];
  const lamp = { color: WARM, glow: fin.glow };
  for (const s of [-1, 1]) {
    f.quad(at(a, s), at(front, s), at(back, s), at(d, s), [s, 0, 0], { color: RED });
    f.quad(at(front, s), at(b, s), at(c, s), at(back, s), [s, 0, 0], lamp);
  }
  const edge = (p: P2, q: P2, out: P3, paint: Paint) =>
    f.quad(at(p, -1), at(p, 1), at(q, 1), at(q, -1), out, paint);
  edge(a, front, [0, 0.5, -1], { color: CREAM });
  edge(front, b, [0, 0.5, -1], lamp);
  edge(b, c, [0, 1, 0], lamp);
  edge(c, back, [0, 0, 1], lamp);
  edge(back, d, [0, 0, 1], { color: CREAM });

  const [high, low] = [p2(belly.skirt[0]!), p2(belly.skirt[1]!)];
  const { inner, outer, ring } = belly.lamp;
  const flat = low[1];
  f.band(high, low, -1, { color: BELLY });
  f.band(low, [outer, flat], -1, { color: BELLY });
  f.band([outer, flat], [inner, flat], -1, { color: COOL, glow: ring, lamp: Lamp.Belly });
  f.band([inner, flat], [0, flat], -1, { color: BELLY });

  const stripe = { color: COOL, glow: belly.stripe.glow };
  const { half, from, to } = belly.stripe;
  const under = flat - arrows.over;
  f.quad(
    [-half, under, from],
    [half, under, from],
    [half, under, to],
    [-half, under, to],
    [0, -1, 0],
    stripe,
  );
  for (const at of arrows.belly.at) arrow(f, 0, at, arrows.belly, () => flat, -1, stripe);
  const dark = { color: SLATE };
  const [band, rim] = [deck.band, deck.rim];
  const slope = (rim[1]! - band[1]!) / (rim[0]! - band[0]!);
  const onDeck = (px: number, pz: number) => band[1]! + slope * (Math.hypot(px, pz) - band[0]!);
  for (const s of [-1, 1]) {
    for (const at of arrows.deck.at) arrow(f, s * arrows.deck.x, at, arrows.deck, onDeck, 1, dark);
    for (const [k, up] of [
      [2, 1],
      [3, -1],
    ] as const)
      for (const at of arrows.block.at)
        arrow(f, s * arrows.block.x, at, arrows.block, beamAt(engine.cuts, k), up, {
          color: CREAM,
        });
  }
  for (const at of arrows.prow.at) {
    arrow(f, 0, at, arrows.prow, beamAt(prow.cuts, 2), 1, dark);
    arrow(f, 0, at, arrows.prow, beamAt(prow.cuts, 3), -1, dark);
  }

  const steps = 10;
  for (const s of [-1, 1]) {
    const paint = { color: s < 0 ? PORT : STARBOARD, glow: side.glow };
    const spot = (i: number, k: number): P3 => {
      const turn = ((side.from + ((side.to - side.from) * i) / steps) * Math.PI) / 180;
      const round = ((k * 60 - 90) * Math.PI) / 180;
      const r = side.radius + side.size * Math.cos(round);
      return [s * r * Math.sin(turn), side.y + side.size * Math.sin(round), -r * Math.cos(turn)];
    };
    for (let i = 0; i < steps; i++)
      for (let k = 0; k < 3; k++) {
        const [px, , pz] = spot(i, 0);
        const out: P3 = [px, (k - 1) * 1.5, pz];
        f.quad(spot(i, k), spot(i + 1, k), spot(i + 1, k + 1), spot(i, k + 1), out, paint);
      }
  }
  return f.build();
}

/** Paint and lamps for anything built of `Facets`. `lamps` is the light of the engine's lamp and of the belly's. */
export const trimMaterial = (ctx: RenderContext, lamps: Vector2): ShaderMaterial =>
  new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: trimVert,
    fragmentShader: ctx.glsl(trimFrag),
    uniforms: { uLamps: { value: lamps } },
  });

/** All parts of one ship, in one draw call. */
export class ShipTrim {
  readonly object: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly lamps = new Vector2();

  constructor(ctx: RenderContext) {
    this.object = new Mesh(trimGeometry(), trimMaterial(ctx, this.lamps));
    this.object.name = 'ship-trim';
  }

  /** `burn` is 0 to 1, and `belly` the light of the dodge's lamp, 1 when it is ready. */
  update(burn: number, belly: number): void {
    const { idle, full } = TUNING.engine;
    this.lamps.set(idle + (full - idle) * burn, belly);
  }

  dispose(): void {
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
