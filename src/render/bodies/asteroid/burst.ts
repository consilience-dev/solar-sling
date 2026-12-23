import {
  Color,
  DynamicDrawUsage,
  GLSL3,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import type { BodyViewFrame, RenderContext } from '../../core/types';
import trailFrag from './glsl/trail.frag.glsl?raw';
import trailVert from './glsl/trail.vert.glsl?raw';
import { LightRig } from './lights';
import { rockMaterial } from './material';
import { buildRockGeometry, DETAIL, SHAPES } from './shapes';

const TUNING = {
  /** Bursts alive at once. The oldest is recycled. */
  bursts: 6,
  minFragments: 12,
  maxFragments: 20,
  puffs: 3,
  /** Fragments keep this share of the impact velocity and scatter by `spread` of its speed. */
  carry: 0.4,
  spread: 0.55,
  minSpread: 7,
  maxSpread: 30,
  sizeMin: 0.1,
  sizeMax: 0.34,
  lifeMin: 0.7,
  lifeMax: 1.35,
  spinMax: 9,
  puffSize: 1.7,
  puffLife: 0.8,
  puffDrift: 0.25,
  maxDt: 0.1,
};

export interface FragmentBurst {
  readonly object: Group;
  /** World position, velocity of the impact in world units per second, rock tint, and radius of the broken rock. */
  trigger(position: Vector3, velocity: Vector3, tint: string, radius?: number): void;
  update(frame: Pick<BodyViewFrame, 'dt' | 'lights' | 'camera'>): void;
  dispose(): void;
}

/** Pool of rock-breaking bursts: tumbling fragments with fading trails and a puff of dust. Two draw calls. */
export function createFragmentBurst(ctx: RenderContext, seed = 0): FragmentBurst {
  const T = TUNING;
  const rng = makeRng(derive(seed, 'rock-burst'));
  const rig = new LightRig();
  const uClock = { value: 0 };
  const perBurst = T.maxFragments + T.puffs;
  const total = T.bursts * perBurst;

  const attribute = (size: number) => {
    const a = new InstancedBufferAttribute(new Float32Array(total * size), size);
    a.setUsage(DynamicDrawUsage);
    return a;
  };
  // Both draws read the same flight data, so a trail can never leave its fragment.
  const flight = {
    aOrigin: attribute(4),
    aLaunch: attribute(4),
    aSize: attribute(1),
    aSpin: attribute(4),
    aRock: attribute(4),
    aTint: attribute(3),
    aTrail: attribute(4),
  };
  type Key = keyof typeof flight;
  const instanced = (base: InstancedBufferGeometry, keys: Key[]) => {
    for (const key of keys) base.setAttribute(key, flight[key]);
    base.instanceCount = total;
    return base;
  };
  const rock = buildRockGeometry(seed, DETAIL.fragment);
  const quad = new PlaneGeometry(2, 2);
  const fragments = instanced(new InstancedBufferGeometry().copy(rock as InstancedBufferGeometry), [
    'aOrigin',
    'aLaunch',
    'aSize',
    'aSpin',
    'aRock',
    'aTint',
  ]);
  const trails = instanced(
    new InstancedBufferGeometry().copy(quad as unknown as InstancedBufferGeometry),
    ['aOrigin', 'aLaunch', 'aSize', 'aTrail'],
  );
  rock.dispose();
  quad.dispose();

  const rockMat = rockMaterial(ctx, rig, new Color(1, 1, 1), { burst: { uClock } });
  const trailMat = new ShaderMaterial({
    glslVersion: GLSL3,
    uniforms: { ...ctx.shared, uClock },
    vertexShader: ctx.glsl(trailVert),
    fragmentShader: ctx.glsl(trailFrag),
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    side: 2,
  });
  const object = new Group();
  object.name = 'fragment-burst';
  for (const mesh of [new Mesh(fragments, rockMat), new Mesh(trails, trailMat)]) {
    mesh.frustumCulled = false;
    object.add(mesh);
  }

  const color = new Color();
  const v = new Vector3();
  const dir = new Vector3();
  let next = 0;

  return {
    object,

    trigger(position, velocity, tint, radius = 1) {
      color.set(tint);
      const base = next * perBurst;
      next = (next + 1) % T.bursts;
      const speed = velocity.length();
      const spread = Math.min(Math.max(speed * T.spread, T.minSpread), T.maxSpread);
      const live = rng.int(T.minFragments, T.maxFragments);
      for (let k = 0; k < perBurst; k++) {
        const i = base + k;
        const puff = k >= T.maxFragments;
        dir.set(rng.normal(), rng.normal(), rng.normal()).normalize();
        v.copy(velocity)
          .multiplyScalar(T.carry)
          .addScaledVector(dir, spread * (puff ? T.puffDrift : rng.range(0.35, 1)));
        const life = puff ? T.puffLife : rng.range(T.lifeMin, T.lifeMax);
        // Small ones are common, big ones rare.
        const size = puff ? T.puffSize : T.sizeMin + (T.sizeMax - T.sizeMin) * rng.float() ** 2;
        const start = puff ? 0 : 0.5 * radius;
        flight.aOrigin.setXYZW(
          i,
          position.x + dir.x * start,
          position.y + dir.y * start,
          position.z + dir.z * start,
          uClock.value,
        );
        flight.aLaunch.setXYZW(i, v.x, v.y, v.z, puff || k < live ? life : 0);
        flight.aSize.setX(i, size * radius);
        dir.set(rng.normal(), rng.normal(), rng.normal()).normalize();
        flight.aSpin.setXYZW(i, dir.x, dir.y, dir.z, rng.range(-T.spinMax, T.spinMax));
        flight.aRock.setXYZW(
          i,
          puff ? SHAPES : rng.int(0, SHAPES - 1),
          rng.range(0.85, 1.3),
          rng.float(),
          rng.range(0, 20),
        );
        flight.aTint.setXYZ(i, color.r, color.g, color.b);
        flight.aTrail.setXYZW(i, color.r, color.g, color.b, puff ? 1 : 0);
      }
      for (const a of Object.values(flight)) a.needsUpdate = true;
    },

    update(frame) {
      uClock.value += Math.min(Math.max(frame.dt, 0), T.maxDt);
      rig.update(frame.lights, frame.camera);
    },

    dispose() {
      object.removeFromParent();
      fragments.dispose();
      trails.dispose();
      rockMat.dispose();
      trailMat.dispose();
      object.clear();
    },
  };
}
