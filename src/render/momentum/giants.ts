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

/**
 * The big bodies of a map: they stand still, and a pilot finds the way by them. A ship hits balls, so each body is made
 * of the balls of the course. `course-rocks.ts` draws those and the larger stones of the rings, and this file the small
 * stones and the dust.
 */
const TUNING = {
  /** Loose stones round a body, in shares of its radius. They are out of every way, and nothing hits them. */
  rubble: {
    count: 900,
    from: 1.3,
    to: 1.8,
    size: [0.004, 0.016] as const,
    /** The larger ones, which are rocks like any other but for that. */
    large: { count: 260, size: [0.014, 0.06] as const },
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

/** The big bodies of a course. */
export const giantsOf = (leg: momentum.FlightLeg): readonly Giant[] =>
  ((leg as { giants?: readonly Giant[] }).giants ?? []).filter((g) => GIANT_KINDS.includes(g.kind));

/** A ring of rubble: round what, how large that is, and how the ring leans. World axes. */
export interface RubbleRing {
  middle: Vector3;
  radius: number;
  lean: Quaternion;
}

export function ringsOf(leg: momentum.FlightLeg): RubbleRing[] {
  const rng = makeRng(leg.seed).fork('giants');
  return giantsOf(leg)
    .filter(({ kind }) => kind === 'rubble')
    .map(({ rocks }) => {
      const { x, y, z, radius } = leg.rocks[rocks[0]!]!;
      const { lean } = TUNING.rubble;
      const way = new Euler(rng.range(-lean, lean), 0, rng.range(-lean, lean), 'XZY');
      return { middle: new Vector3(x, y, -z), radius, lean: new Quaternion().setFromEuler(way) };
    });
}

/** A stone of a ring: how far out, how high over its plane, where on the way round, and how large, all in cu but the way. */
export interface RingStone {
  far: number;
  over: number;
  turn: number;
  size: number;
}

/** Most stones are small. */
function ringStone(rng: Rng, radius: number, size: readonly [number, number]): RingStone {
  const { from, to, thick } = TUNING.rubble;
  return {
    turn: rng.range(0, 2 * Math.PI),
    size: radius * (size[0] + (size[1] - size[0]) * rng.float() ** 3),
    far: radius * rng.range(from, to),
    over: rng.normal() * thick * radius * 0.5,
  };
}

/** Those of a ring that are large enough to be drawn as rocks. */
export const largeStones = (rng: Rng, radius: number): RingStone[] =>
  Array.from({ length: TUNING.rubble.large.count }, () =>
    ringStone(rng, radius, TUNING.rubble.large.size),
  );

/** Where a stone of a ring is at a time, in world axes. */
export function stoneAt({ middle, lean }: RubbleRing, stone: RingStone, t: number, out: Vector3) {
  const a = stone.turn - TUNING.rubble.turns * t;
  return out
    .set(Math.cos(a) * stone.far, stone.over, Math.sin(a) * stone.far)
    .applyQuaternion(lean)
    .add(middle);
}

interface Skin {
  position: number[];
  normal: number[];
  body: number[];
}

/** The stones of a ring of rubble round a ball with this radius, flat round the y axis. */
function stones(rng: Rng, radius: number): Skin {
  const { count, size } = TUNING.rubble;
  const stone = new IcosahedronGeometry(1, 0).getAttribute('position');
  const position: number[] = [];
  const normal: number[] = [];
  const body: number[] = [];
  const [p, n] = [new Vector3(), new Vector3()];
  for (let i = 0; i < count; i++) {
    const { turn, size: big, far, over } = ringStone(rng, radius, size);
    const at = new Vector3(Math.cos(turn) * far, over, Math.sin(turn) * far);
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
      body.push(1, 0, 2, radius);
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

  /** A ring leans by `lean` and goes round. */
  add(skin: Skin, middle: Vector3, lean: Quaternion): void {
    const v = new Vector3();
    const axis = new Vector3(0, 1, 0).applyQuaternion(lean);
    for (const key of ['position', 'normal'] as const)
      for (let i = 0; i < skin[key].length; i += 3) {
        v.fromArray(skin[key], i);
        v.applyQuaternion(lean);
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
  constructor(ctx: RenderContext, leg: momentum.FlightLeg, star: Vector3 | null = null) {
    const { sun, rubble } = TUNING;
    const light = star ? new Vector4(star.x, star.y, star.z, 1) : new Vector4(...sun.way, 0);
    const solid = new ShaderMaterial({
      ...{ name: 'giants', glslVersion: GLSL3 },
      ...{ vertexShader: giantsVert, fragmentShader: ctx.glsl(giantsFrag) },
      uniforms: {
        uTurn: this.turn,
        uSun: { value: light },
        uSunColor: { value: sun.color },
      },
    });
    const dust = new ShaderMaterial({
      ...{ name: 'giants-dust', glslVersion: GLSL3 },
      ...{ vertexShader: giantsVert, fragmentShader: ctx.glsl(giantsFrag) },
      uniforms: solid.uniforms,
      defines: {
        SHEET: '',
        FROM: rubble.from.toFixed(3),
        TO: rubble.to.toFixed(3),
      },
      ...{ transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide },
    });
    const rng = makeRng(leg.seed).fork('giants-stones');
    const [bodies, sheets] = [new Pile(), new Pile()];
    for (const { middle, radius, lean } of ringsOf(leg)) {
      bodies.add(stones(rng, radius), middle, lean);
      sheets.add(sheet(radius), middle, lean);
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
