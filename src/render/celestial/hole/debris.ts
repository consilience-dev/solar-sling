import {
  type BufferGeometry,
  type Color,
  GLSL3,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  type IUniform,
  Matrix3,
  Matrix4,
  Mesh,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three';
import { makeRng } from '@/core/prng';
import type { RenderContext } from '../../core/types';
import frag from './glsl/debris.frag.glsl?raw';
import vert from './glsl/debris.vert.glsl?raw';

/** Rocks and a moon that go round a hole outside its gas. Next to them one sees how large it is. */

const TUNING = {
  seed: 93,
  /** How many, how far out, how flat their ring is, and their sizes, horizon radii. */
  rocks: {
    many: 600,
    from: 12.5,
    to: 34,
    flat: 0.03,
    small: 0.006,
    large: 0.06,
    few: 2.6,
    fine: 1,
  },
  moons: [
    [14.8, 6.02, 0.5, 0.3],
    [17.5, 4.3, 0.2, 0.1],
  ],
  moonFine: 8,
  /** How far a rock strays from a ball. */
  uneven: 0.42,
  spin: 0.5,
  stone: [0.34, 0.33, 0.36],
  glow: 2.4,
};

export interface DebrisOptions {
  position: Vector3;
  radius: number;
  axis: Vector3;
  glow: Color;
  /** rad/s of a body at one horizon radius. */
  rate: number;
}

function many(shape: BufferGeometry, orbits: number[], spins: number[]): InstancedBufferGeometry {
  const all = new InstancedBufferGeometry();
  all.setAttribute('position', shape.getAttribute('position'));
  all.setAttribute('normal', shape.getAttribute('normal'));
  all.setAttribute('aOrbit', new InstancedBufferAttribute(new Float32Array(orbits), 4));
  all.setAttribute('aSpin', new InstancedBufferAttribute(new Float32Array(spins), 4));
  all.instanceCount = orbits.length / 4;
  return all;
}

export function makeDebris(ctx: RenderContext, options: DebrisOptions) {
  const { position, radius, axis, glow, rate } = options;
  const { rocks, moons, moonFine, uneven, spin, stone } = TUNING;
  const rng = makeRng(TUNING.seed);
  const toWorld = new Matrix3().setFromMatrix4(
    new Matrix4().makeRotationFromQuaternion(
      new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), axis),
    ),
  );
  const clock: IUniform<number> = { value: 0 };
  const material = new ShaderMaterial({
    ...{ name: 'hole-debris', glslVersion: GLSL3 },
    vertexShader: vert,
    fragmentShader: ctx.glsl(frag),
    uniforms: {
      ...{ uHole: { value: position }, uRadius: { value: radius }, uToWorld: { value: toWorld } },
      ...{ uClock: clock, uRate: { value: rate }, uTurn: { value: 1 } },
      uGlow: { value: new Vector3(glow.r, glow.g, glow.b).multiplyScalar(TUNING.glow) },
      uStone: { value: new Vector3(...stone) },
    },
  });
  // A ball with dents, faceted as broken stone is.
  const rock = new IcosahedronGeometry(1, rocks.fine);
  const at = rock.getAttribute('position');
  const dents = Array.from({ length: 7 }, () =>
    new Vector3(rng.normal(), rng.normal(), rng.normal()).normalize(),
  );
  const p = new Vector3();
  for (let i = 0; i < at.count; i++) {
    p.fromBufferAttribute(at, i);
    const deep = dents.reduce((sum, d) => Math.max(sum, p.dot(d) - 0.55), 0);
    at.setXYZ(i, ...p.multiplyScalar(1 - uneven * 1.6 * deep).toArray());
  }
  rock.computeVertexNormals();
  const [orbits, spins]: [number[], number[]] = [[], []];
  const spun = () => {
    p.set(rng.normal(), rng.normal(), rng.normal()).normalize();
    spins.push(p.x, p.y, p.z, rng.range(-spin, spin));
  };
  for (let i = 0; i < rocks.many; i++) {
    const r = rocks.from + (rocks.to - rocks.from) * rng.float() ** 1.4;
    const size =
      rocks.small / rng.range((rocks.small / rocks.large) ** rocks.few, 1) ** (1 / rocks.few);
    orbits.push(r, rng.range(0, 2 * Math.PI), rng.normal() * rocks.flat * r, size);
    spun();
  }
  const object = new Mesh(many(rock, orbits, spins), material);
  const moonSpins = moons.flatMap(() => [0, 0, 1, 0.02]);
  const ball = new Mesh(
    many(new IcosahedronGeometry(1, moonFine), moons.flat(), moonSpins),
    material,
  );
  object.add(ball);
  object.frustumCulled = ball.frustumCulled = false;
  return {
    object,
    update(time: number): void {
      clock.value = time;
    },
    dispose(): void {
      object.removeFromParent();
      object.geometry.dispose();
      ball.geometry.dispose();
      rock.dispose();
      material.dispose();
    },
  };
}
