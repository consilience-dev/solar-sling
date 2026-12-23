import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  GLSL3,
  Group,
  IcosahedronGeometry,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
  TorusGeometry,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import type { CruiseState, LegSpec, Rng } from '@/contracts';
import { makeRng } from '@/core/prng';
import { GAME_COLORS } from '../core/palettes';
import type { RenderContext } from '../core/types';
import solidFrag from './glsl/solid.frag.glsl?raw';
import solidVert from './glsl/solid.vert.glsl?raw';
import { wreckPlace, wreckSize } from './landmarks';
import { Instances } from './marks';
import { type CruisePose, hazardAt } from './pose';

const TUNING = {
  /** Drawn from this far ahead until this far behind the ship, cu. */
  ahead: 5200,
  behind: 40,
  rockDetail: 9,
  /** Rocks that look smaller than this (radius over distance) are drawn with fewer triangles. */
  far: { detail: 3, below: 0.05 },
  /**
   * A rock that has passed the ship shrinks before it can cover the camera: within this many of its
   * own radii, and over this many cu behind the ship.
   */
  passed: { radii: 2.2, over: 20 },
  podSize: 4.2,
  scrapSize: 3.4,
  spinRate: [0.15, 0.7] as const,
  /** A hulk turns slowly. Share of the usual spin. */
  wreckSpin: 0.15,
  fragments: { capacity: 48, rocks: 15, scrap: 5, speed: 30, life: 1 },
  /**
   * Full colour up to the first distance, cu, dim from the second, and a dark shape from the third. The gains
   * are for the last two, and the tone is that of the sky.
   */
  fade: {
    at: [400, 1200, 2400] as const,
    gain: [0.25, 0.07] as const,
    tone: [0.62, 0.78, 1.35] as const,
  },
  /** Light of a ring on the rocks, and how far it reaches, cu. */
  ringLight: { gain: 1.1, reach: 45 },
  wreckTint: '#93a0b5',
  rockTints: ['#6b5a78', '#7d6a5c', '#4f5f7a'] as const,
};

interface Solid {
  x: number;
  y: number;
  z: number;
  size: number;
  axis: Vector3;
  rate: number;
  tint: Color;
  kind: 0 | 1 | 2 | 3;
  /** Index into hazards (rocks), pickups or landmarks (wrecks). */
  source: number;
}

/** A piece of smashed debris. */
interface Fragment {
  p: Vector3;
  v: Vector3;
  axis: Vector3;
  rate: number;
  size: number;
  tint: Color;
  age: number;
  life: number;
}

/** A nut: hexagonal ring. */
function nutGeometry(): BufferGeometry {
  const sides = 6;
  const position: number[] = [];
  const ring = (r: number, z: number, i: number) => {
    const a = (i / sides) * 2 * Math.PI;
    return [r * Math.cos(a), r * Math.sin(a), z] as const;
  };
  const quad = (...p: ReadonlyArray<readonly [number, number, number]>) => {
    for (const k of [0, 1, 2, 0, 2, 3]) position.push(...p[k]!);
  };
  const [outer, inner, h] = [1, 0.52, 0.34];
  for (let i = 0; i < sides; i++) {
    const j = i + 1;
    quad(ring(outer, -h, i), ring(outer, -h, j), ring(outer, h, j), ring(outer, h, i));
    quad(ring(inner, -h, i), ring(inner, h, i), ring(inner, h, j), ring(inner, -h, j));
    quad(ring(inner, h, i), ring(outer, h, i), ring(outer, h, j), ring(inner, h, j));
    quad(ring(inner, -h, i), ring(inner, -h, j), ring(outer, -h, j), ring(outer, -h, i));
  }
  return new InstancedBufferGeometry().setAttribute(
    'position',
    new Float32BufferAttribute(position, 3),
  );
}

/** A delivery box with a lamp on top. */
function podGeometry(): BufferGeometry {
  const parts = [
    new BoxGeometry(1.7, 1, 1.1, 1, 1, 1),
    new BoxGeometry(1.5, 1.14, 0.95),
    new CylinderGeometry(0.12, 0.16, 0.22, 8).translate(0, 0.62, 0),
  ].map((g) => g.toNonIndexed());
  const position = parts.flatMap((g) => Array.from(g.getAttribute('position').array));
  return new InstancedBufferGeometry().setAttribute(
    'position',
    new Float32BufferAttribute(position, 3),
  );
}

/** A torn-open station: part of a ring, a hub, spokes and two bent solar panels. */
function wreckGeometry(): BufferGeometry {
  const parts = [
    new TorusGeometry(0.85, 0.09, 8, 40, 4.3),
    new TorusGeometry(0.85, 0.07, 6, 6, 0.9).rotateZ(4.9).translate(0.12, -0.2, 0.25),
    new CylinderGeometry(0.17, 0.22, 0.9, 10).rotateX(1.57),
    new CylinderGeometry(0.03, 0.03, 0.75, 6).translate(0, 0.45, 0),
    new CylinderGeometry(0.03, 0.03, 0.75, 6).translate(0, 0.45, 0).rotateZ(2.1),
    new CylinderGeometry(0.03, 0.03, 0.5, 6).translate(0, 0.35, 0).rotateZ(4.2),
    new BoxGeometry(0.34, 0.9, 0.02).rotateY(0.4).translate(0.12, 0.1, 0.75),
    new BoxGeometry(0.34, 0.6, 0.02).rotateZ(0.6).translate(-0.2, -0.25, 0.8),
  ].map((g) => g.toNonIndexed());
  const position = parts.flatMap((g) => Array.from(g.getAttribute('position').array));
  return new InstancedBufferGeometry().setAttribute(
    'position',
    new Float32BufferAttribute(position, 3),
  );
}

/** Pool of the rocks that are far away. The first four pools are the kinds of `Solid`. */
const FAR_ROCKS = 4;

/** Debris, wrecks, snack pods and scrap as solid objects at their true positions. Five draw calls at most. */
export class CruiseSolids {
  readonly object = new Group();
  private readonly solids: Solid[] = [];
  private readonly fragments: Fragment[] = [];
  private readonly rng: Rng;
  private readonly pools: Instances[] = [];
  private readonly material: ShaderMaterial;
  private readonly at = new Vector3();

  /** With `fades`, rocks lose colour and light with distance, for flights through open space. */
  constructor(ctx: RenderContext, leg: LegSpec, fades = false) {
    const rng = makeRng(leg.seed).fork('cruise-solids');
    const add = (s: Pick<Solid, 'x' | 'y' | 'z' | 'size' | 'tint' | 'kind' | 'source'>) =>
      this.solids.push({
        ...s,
        axis: new Vector3(rng.normal(), rng.normal(), rng.normal() + 0.01).normalize(),
        rate: rng.range(...TUNING.spinRate) * (rng.chance(0.5) ? 1 : -1),
      });
    leg.hazards.forEach((h, source) => {
      if (h.kind !== 'debris') return;
      const tint = new Color(rng.pick(TUNING.rockTints));
      add({ x: h.x, y: h.y, z: -h.z, size: h.radius, tint, kind: 0, source });
    });
    leg.pickups.forEach((p, source) => {
      if (p.kind !== 'snacks' && p.kind !== 'scrap') return;
      const pod = p.kind === 'snacks';
      const size = pod ? TUNING.podSize : TUNING.scrapSize;
      const tint = GAME_COLORS[p.kind];
      add({ x: p.x, y: p.y, z: -p.z, size, tint, kind: pod ? 1 : 2, source });
    });
    leg.landmarks?.forEach((l, source) => {
      if (l.kind !== 'wreck') return;
      const { x, y, z } = wreckPlace(l);
      add({ x, y, z, size: wreckSize(l), tint: new Color(TUNING.wreckTint), kind: 3, source });
    });
    // Near ones first, so that the GPU can skip what they hide.
    this.solids.sort((a, b) => b.z - a.z);
    this.rng = rng.fork('fragments');
    this.material = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: solidVert,
      fragmentShader: ctx.glsl(solidFrag),
      uniforms: {
        uTime: ctx.shared.uTime,
        uKey: { value: new Color(1, 0.88, 0.72) },
        uFill: { value: new Color(0.5, 0.45, 1) },
        uHazard: { value: GAME_COLORS.hazard },
        uFade: { value: fades ? new Vector3(...TUNING.fade.at) : new Vector3() },
        uFadeTone: { value: new Color(...TUNING.fade.tone) },
        uFadeGain: { value: new Vector2(...TUNING.fade.gain) },
        uRing: { value: [new Vector4(), new Vector4()] },
        uRingAxis: { value: [new Vector3(), new Vector3()] },
        uRingLight: { value: [new Vector3(), new Vector3()] },
      },
      defines: { RING_REACH: TUNING.ringLight.reach.toFixed(1) },
      side: 2,
    });
    const rock = (detail: number) =>
      new InstancedBufferGeometry().setAttribute(
        'position',
        new IcosahedronGeometry(1, detail).getAttribute('position'),
      );
    [
      rock(TUNING.rockDetail),
      podGeometry(),
      nutGeometry(),
      wreckGeometry(),
      rock(TUNING.far.detail),
    ].forEach((geometry, kind) => {
      const count = this.solids.filter((s) => s.kind === kind % FAR_ROCKS).length;
      const g = geometry as InstancedBufferGeometry;
      this.pools.push(
        new Instances(g, count + (kind % 2 ? 1 : TUNING.fragments.capacity), {
          iPlace: 4,
          iSpin: 4,
          iTint: 4,
        }),
      );
      const mesh = new Mesh(g, this.material);
      mesh.name = `cruise-solids-${kind}`;
      mesh.frustumCulled = false;
      this.object.add(mesh);
    });
  }

  /** Rings that shine on what is near them, two at most. */
  setRings(
    rings: ReadonlyArray<{
      middle: Vector3;
      normal: Vector3;
      radius: number;
      color: Color;
      gain: number;
    }>,
  ): void {
    const { uRing, uRingAxis, uRingLight } = this.material.uniforms;
    for (let i = 0; i < 2; i++) {
      const ring = rings[i];
      const light = (uRingLight!.value as Vector3[])[i]!.setScalar(0);
      if (!ring) continue;
      const { middle, normal, radius, color, gain } = ring;
      (uRing!.value as Vector4[])[i]!.set(middle.x, middle.y, middle.z, radius);
      (uRingAxis!.value as Vector3[])[i]!.copy(normal);
      light.set(color.r, color.g, color.b).multiplyScalar(gain * TUNING.ringLight.gain);
    }
  }

  /** Breaks a rock at `at` into pieces and scrap that tumble away from the ship's own motion. */
  shatter(at: Vector3, carried: Vector3, radius: number): void {
    const { rng, fragments } = this;
    const { capacity, rocks, scrap, speed, life } = TUNING.fragments;
    for (let i = 0; i < rocks + scrap && fragments.length < capacity; i++) {
      const out = new Vector3(rng.normal(), rng.normal(), rng.normal() - 0.6).normalize();
      const isScrap = i >= rocks;
      fragments.push({
        p: at.clone().addScaledVector(out, radius * rng.range(0.2, 0.7)),
        v: carried.clone().addScaledVector(out, speed * rng.range(0.4, 1.1)),
        axis: new Vector3(rng.normal(), rng.normal(), rng.normal() + 0.01).normalize(),
        rate: rng.range(3, 11),
        size: isScrap ? 1 : radius * rng.range(0.07, 0.26),
        tint: isScrap ? GAME_COLORS.scrap : new Color(rng.pick(TUNING.rockTints)),
        age: 0,
        life: life * rng.range(0.6, 1.1),
      });
    }
  }

  private drawFragments(dt: number): void {
    let kept = 0;
    for (const f of this.fragments) {
      f.age += dt;
      if (f.age >= f.life) continue;
      this.fragments[kept++] = f;
      f.p.addScaledVector(f.v, dt);
      const kind = f.tint === GAME_COLORS.scrap ? 2 : 0;
      const pool = this.pools[kind]!;
      const i = pool.next();
      if (i < 0) continue;
      const size = f.size * Math.min(1, 3 * (1 - f.age / f.life));
      pool.array(0).set([f.p.x, f.p.y, f.p.z, size], i * 4);
      pool.array(1).set([f.axis.x, f.axis.y, f.axis.z, f.age * f.rate], i * 4);
      pool.array(2).set([f.tint.r, f.tint.g, f.tint.b, kind], i * 4);
    }
    this.fragments.length = kept;
  }

  /**
   * With `eye`, the place of the camera, the flight may go any way: nothing is left out behind the ship,
   * and rocks between the camera and the ship make room.
   */
  update(s: CruiseState, pose: CruisePose, time: number, dt: number, eye?: Vector3): void {
    for (const pool of this.pools) pool.count = 0;
    for (const o of this.solids) {
      const taken = o.kind === 0 ? s.hazardFlag : s.pickupTaken;
      const gone = o.kind !== 3 && taken[o.source];
      const p = this.at.set(o.x, o.y, o.z);
      if (o.kind === 0) hazardAt(s.leg.hazards[o.source]!, pose.t, p).setZ(-p.z);
      let ahead = pose.position.z - p.z;
      if (gone || ahead > TUNING.ahead || (!eye && ahead < -TUNING.behind)) continue;
      // How far past the ship, as the camera looks at it.
      const past = eye ? this.pastShip(p, pose.position, eye) : 0;
      if (eye) ahead = p.distanceTo(eye);
      const far = o.kind === 0 && o.size < ahead * TUNING.far.below;
      const pool = this.pools[far ? FAR_ROCKS : o.kind]!;
      const i = pool.next();
      if (i < 0) continue;
      let { size } = o;
      if (eye && o.kind === 0 && past < 0) {
        const { radii, over } = TUNING.passed;
        const room = Math.min(1, p.distanceTo(eye) / (radii * size));
        size *= 1 - (1 - room) * Math.min(1, -past / over);
      }
      pool.array(0).set([p.x, p.y, p.z, size], i * 4);
      const spin = o.kind === 3 ? TUNING.wreckSpin : 1;
      pool.array(1).set([o.axis.x, o.axis.y, o.axis.z, time * o.rate * spin], i * 4);
      pool.array(2).set([o.tint.r, o.tint.g, o.tint.b, o.kind], i * 4);
    }
    this.drawFragments(dt);
    for (const pool of this.pools) pool.upload();
  }

  private pastShip(p: Vector3, ship: Vector3, eye: Vector3): number {
    const { x, y, z } = ship;
    const [dx, dy, dz] = [x - eye.x, y - eye.y, z - eye.z];
    const dot = (p.x - x) * dx + (p.y - y) * dy + (p.z - z) * dz;
    return dot / Math.max(1e-6, Math.hypot(dx, dy, dz));
  }

  dispose(): void {
    this.object.removeFromParent();
    for (const child of this.object.children as Mesh[]) child.geometry.dispose();
    this.material.dispose();
    this.object.clear();
  }
}
