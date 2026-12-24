import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DoubleSide,
  Euler,
  Float32BufferAttribute,
  GLSL3,
  Group,
  IcosahedronGeometry,
  Matrix4,
  Mesh,
  Quaternion,
  RingGeometry,
  ShaderMaterial,
  Vector3,
  Vector4,
} from 'three';
import type { Rng } from '@/contracts';
import { makeRng } from '@/core/prng';
import type { momentum } from '@/sim';
import type { RenderContext } from '../core/types';
import giantsFrag from './glsl/giants.frag.glsl?raw';
import giantsVert from './glsl/giants.vert.glsl?raw';
import { Scars } from './scars';

/**
 * The big bodies of a map: they stand still, and a pilot finds the way by them. A ship hits balls, so each body is made
 * of the balls of the course, and what is drawn is where they are.
 */
const TUNING = {
  detail: 13,
  /** Balls that touch grow together over this share of the smaller one. The skin stands out by a quarter of it at most. */
  neck: 0.12,
  /** The skin has dents, inward only, this deep as a share of the ball. */
  dents: { long: 0.055, split: 0.055, rubble: 0.12 },
  /** The split glows over this share of the ball round the place where the other half is nearest. */
  heat: 1.15,
  /** Loose stones round a body, in shares of its radius. They are out of every way, and nothing hits them. */
  rubble: {
    count: 900,
    from: 1.3,
    to: 1.8,
    size: [0.006, 0.05] as const,
    /** Half of how thick the ring is, and how fast it goes round, rad/s. */
    thick: 0.09,
    turns: 0.02,
    /** It leans from level by up to this much, rad. */
    lean: 0.6,
  },
  /** Light where no star of the course gives any: the same that falls on the ship, from above on the left. */
  sun: { way: [-0.45, 0.68, 0.57] as const, color: new Color(1.5, 1.32, 1.1) },
};

export const GIANT_KINDS = ['long', 'split', 'rubble'] as const;
export type GiantKind = (typeof GIANT_KINDS)[number];
/** One body: the rocks of the leg that it is made of. */
export interface Giant {
  kind: GiantKind;
  rocks: readonly number[];
}
type Ball = Pick<momentum.FlightLeg['rocks'][number], 'x' | 'y' | 'z' | 'radius'>;

/** The big bodies of a course. */
export const giantsOf = (leg: momentum.FlightLeg): readonly Giant[] =>
  ((leg as { giants?: readonly Giant[] }).giants ?? []).filter((g) => GIANT_KINDS.includes(g.kind));

/** How far a point is outside the balls, grown together over `k`. */
function outside(p: Vector3, balls: readonly { at: Vector3; radius: number }[], k: number): number {
  let d = Infinity;
  for (const { at, radius } of balls) {
    const e = p.distanceTo(at) - radius;
    const h = Math.max(0, k - Math.abs(d - e)) / k;
    d = Math.min(d, e) - (Number.isFinite(d) ? (h * h * k) / 4 : 0);
  }
  return d;
}

const clamp = (x: number) => Math.min(1, Math.max(0, x));

/** From 0 to 1, slow and without a direction of its own. */
const lumps = ({ x, y, z }: Vector3): number =>
  0.5 +
  0.25 * Math.sin(x * 4.1 + 2 * Math.sin(y * 2.3)) * Math.sin(y * 5.2 + z) * Math.sin(z * 4.6 - x) +
  0.25 * Math.sin(x * 9.7 + z * 3.1) * Math.sin(y * 8.3 - x * 2.9);

interface Skin {
  position: number[];
  normal: number[];
  body: number[];
}

/** The skin of one body, in world axes round its middle. */
export function giantSkin(kind: GiantKind, rocks: readonly Ball[]) {
  const { detail, neck, dents, heat } = TUNING;
  const middle = new Vector3();
  for (const r of rocks) middle.add(new Vector3(r.x, r.y, -r.z).divideScalar(rocks.length));
  const balls = rocks.map((r) => ({
    at: new Vector3(r.x, r.y, -r.z).sub(middle),
    radius: r.radius,
  }));
  const size = Math.max(...balls.map((b) => b.at.length() + b.radius));
  const k = neck * Math.min(...balls.map((b) => b.radius));
  // From end to end, or straight up where there is only one ball.
  const axis = new Vector3(0, 1, 0);
  if (balls.length > 1) axis.subVectors(balls.at(-1)!.at, balls[0]!.at).normalize();
  const unit = new IcosahedronGeometry(1, detail).getAttribute('position');
  const position: number[] = [];
  const normal: number[] = [];
  const body: number[] = [];
  const [p, q, way] = [new Vector3(), new Vector3(), new Vector3()];
  const slope = [new Vector3(k / 4, 0, 0), new Vector3(0, k / 4, 0), new Vector3(0, 0, k / 4)];
  for (const ball of balls) {
    const others = balls.filter((b) => b !== ball);
    for (let i = 0; i < unit.count; i += 3) {
      const corners = [0, 1, 2].map((j) =>
        way
          .fromBufferAttribute(unit, i + j)
          .normalize()
          .clone(),
      );
      const hidden = corners.every((d) => {
        p.copy(ball.at).addScaledVector(d, ball.radius);
        return others.some((o) => p.distanceTo(o.at) < o.radius - k);
      });
      if (hidden) continue;
      for (const d of corners) {
        let far = ball.radius + k;
        for (let step = 0; step < 8; step++)
          far -= outside(p.copy(ball.at).addScaledVector(d, far), balls, k);
        p.copy(ball.at).addScaledVector(d, far);
        const n = way.set(
          ...(slope.map(
            (e) => outside(q.copy(p).add(e), balls, k) - outside(q.copy(p).sub(e), balls, k),
          ) as [number, number, number]),
        );
        n.normalize();
        p.addScaledVector(
          n,
          -dents[kind] * ball.radius * lumps(q.copy(p).divideScalar(ball.radius)),
        );
        const gap = Math.min(...others.map((o) => p.distanceTo(o.at) - o.radius), Infinity);
        const nearest =
          Math.min(...others.map((o) => ball.at.distanceTo(o.at) - o.radius)) - ball.radius;
        const hot = kind === 'split' ? clamp(1 - (gap - nearest) / (heat * ball.radius)) : 0;
        position.push(p.x, p.y, p.z);
        normal.push(n.x, n.y, n.z);
        body.push(p.dot(axis) / size, hot, GIANT_KINDS.indexOf(kind), size);
      }
    }
  }
  return { middle, size, position, normal, body };
}

/** The stones of a ring of rubble round a ball with this radius, flat round the y axis. */
function stones(rng: Rng, radius: number): Skin {
  const { count, from, to, size, thick } = TUNING.rubble;
  const stone = new IcosahedronGeometry(1, 0).getAttribute('position');
  const position: number[] = [];
  const normal: number[] = [];
  const body: number[] = [];
  const [p, n] = [new Vector3(), new Vector3()];
  for (let i = 0; i < count; i++) {
    const turn = rng.range(0, 2 * Math.PI);
    // Most stones are small.
    const big = radius * (size[0] + (size[1] - size[0]) * rng.float() ** 3);
    const far = radius * rng.range(from, to);
    const at = new Vector3(Math.cos(turn) * far, rng.normal() * thick * radius * 0.5, 0);
    at.z = Math.sin(turn) * far;
    const spin = new Matrix4().makeRotationAxis(
      n.set(rng.normal(), rng.normal(), rng.normal() + 0.01).normalize(),
      rng.range(0, 2 * Math.PI),
    );
    const flat = new Vector3(1, rng.range(0.5, 0.9), rng.range(0.6, 1));
    for (let k = 0; k < stone.count; k++) {
      p.fromBufferAttribute(stone, k).multiply(flat).applyMatrix4(spin);
      n.copy(p).normalize();
      p.multiplyScalar(big).add(at);
      position.push(p.x, p.y, p.z);
      normal.push(n.x, n.y, n.z);
      body.push(1, 0, GIANT_KINDS.indexOf('rubble'), radius);
    }
  }
  return { position, normal, body };
}

/** The plane of that ring, for its dust. */
function sheet(radius: number): Skin {
  const { from, to } = TUNING.rubble;
  const flat = new RingGeometry(from * radius, to * radius, 96, 1).rotateX(-Math.PI / 2);
  const { position, normal } = flat.toNonIndexed().attributes;
  const body = Array.from({ length: position!.count }, () => [1, 0, 2, radius]).flat();
  return { position: [...position!.array], normal: [...normal!.array], body };
}

/** All that is drawn with one shader, as one mesh, because each mesh costs a draw call. */
class Pile {
  private readonly all = { position: [], normal: [], aBody: [], aMiddle: [], aAxis: [] } as Record<
    'position' | 'normal' | 'aBody' | 'aMiddle' | 'aAxis',
    number[]
  >;

  /** A ring leans by `lean` and goes round. What has no lean stands still. */
  add(skin: Skin, middle: Vector3, lean?: Quaternion): void {
    const v = new Vector3();
    const axis = lean ? new Vector3(0, 1, 0).applyQuaternion(lean) : new Vector3();
    for (const key of ['position', 'normal'] as const)
      for (let i = 0; i < skin[key].length; i += 3) {
        v.fromArray(skin[key], i);
        if (lean) v.applyQuaternion(lean);
        this.all[key].push(v.x, v.y, v.z);
      }
    for (const x of skin.body) this.all.aBody.push(x);
    for (let i = 0; i < skin.position.length; i += 3) {
      this.all.aMiddle.push(middle.x, middle.y, middle.z);
      this.all.aAxis.push(axis.x, axis.y, axis.z);
    }
  }

  mesh(name: string, material: ShaderMaterial): Mesh<BufferGeometry, ShaderMaterial> {
    const geometry = new BufferGeometry();
    for (const [key, values] of Object.entries(this.all))
      geometry.setAttribute(key, new Float32BufferAttribute(values, key === 'aBody' ? 4 : 3));
    const mesh = new Mesh(geometry, material);
    mesh.name = name;
    // Its places are counted from the middle of each body.
    mesh.frustumCulled = false;
    mesh.visible = this.all.position.length > 0;
    return mesh;
  }
}

export class Giants {
  readonly object = new Group();
  private readonly turn = { value: 0 };
  private readonly meshes: Mesh<BufferGeometry, ShaderMaterial>[];

  /** `star` is the place of the course's own star, whose light falls on them, in world axes. */
  constructor(
    ctx: RenderContext,
    leg: momentum.FlightLeg,
    star: Vector3 | null = null,
    scars = new Scars(),
  ) {
    const { sun, rubble } = TUNING;
    const light = star ? new Vector4(star.x, star.y, star.z, 1) : new Vector4(...sun.way, 0);
    const solid = new ShaderMaterial({
      ...{ name: 'giants', glslVersion: GLSL3 },
      ...{ vertexShader: giantsVert, fragmentShader: ctx.glsl(giantsFrag) },
      uniforms: {
        ...{
          uTime: ctx.shared.uTime,
          uTurn: this.turn,
          uSun: { value: light },
          uSunColor: { value: sun.color },
        },
        ...scars.uniforms,
      },
      defines: { ...scars.defines },
    });
    const dust = new ShaderMaterial({
      ...{ name: 'giants-dust', glslVersion: GLSL3 },
      ...{ vertexShader: giantsVert, fragmentShader: ctx.glsl(giantsFrag) },
      uniforms: solid.uniforms,
      defines: {
        ...scars.defines,
        SHEET: '',
        FROM: rubble.from.toFixed(3),
        TO: rubble.to.toFixed(3),
      },
      ...{ transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide },
    });
    const rng = makeRng(leg.seed).fork('giants');
    const [bodies, sheets] = [new Pile(), new Pile()];
    for (const { kind, rocks } of giantsOf(leg)) {
      const skin = giantSkin(
        kind,
        rocks.map((i) => leg.rocks[i]!),
      );
      bodies.add(skin, skin.middle);
      if (kind !== 'rubble') continue;
      const { lean } = rubble;
      const way = new Euler(rng.range(-lean, lean), 0, rng.range(-lean, lean), 'XZY');
      const leans = new Quaternion().setFromEuler(way);
      bodies.add(stones(rng, skin.size), skin.middle, leans);
      sheets.add(sheet(skin.size), skin.middle, leans);
    }
    this.meshes = [bodies.mesh('giants', solid), sheets.mesh('giants-dust', dust)];
    this.object.add(...this.meshes);
  }

  update(dt: number): void {
    this.turn.value += TUNING.rubble.turns * dt;
  }

  dispose(): void {
    this.object.removeFromParent();
    for (const { geometry, material } of this.meshes) {
      geometry.dispose();
      material.dispose();
    }
  }
}
