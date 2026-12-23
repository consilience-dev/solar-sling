import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  GLSL3,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  RawShaderMaterial,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { Rng } from '@/contracts';
import { makeRng } from '@/core/prng';
import type { BodyViewFrame, RenderContext } from '../core/types';
import { createShip, type ShipView, type ShipVisualState } from '../ship';
import burstFrag from './glsl/burst.frag.glsl?raw';
import burstVert from './glsl/burst.vert.glsl?raw';
import shardFrag from './glsl/shard.frag.glsl?raw';
import shardVert from './glsl/shard.vert.glsl?raw';

const TUNING = {
  seed: 7,
  shards: 72,
  size: [0.08, 0.55] as const,
  speed: [0.9, 6.5] as const,
  spin: [0.15, 1.1] as const,
  stretch: [0.6, 1.9] as const,
  /** One torn plate: corners, how deep the tears go, how far it bends and its thickness, in its own radii. */
  plate: { corners: 11, tear: 0.5, bend: 0.42, thickness: 0.09, rings: 3 },
  brake: 0.8,
  burstRadius: 11,
  /** Of the flash, when the player asked for less flashing. */
  calmBurst: 0.3,
  /** The dome leaves toward the camera's side and turns over slowly. */
  domeVelocity: [0.7, 1.25] as const,
  domeSpin: 1.05,
  domeSize: 1.35,
};

/** What is left of the saucer: pieces of hull, a fireball, and the dome with the crew still in it. */
export class Wreck {
  /** Units are ship radii; +Y is up. */
  readonly object = new Group();
  private readonly shards: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly burst: Mesh<PlaneGeometry, RawShaderMaterial>;
  private readonly capsule = new Group();
  private readonly crew: ShipView;
  private readonly spin = new Vector3(0.75, 0.2, -0.63).normalize();
  private readonly look: ShipVisualState = {
    beta: 0,
    w: 0,
    heading: new Vector3(0, 0, -1),
    steer: 0,
    boosting: false,
    tethered: false,
    tetherDir: null,
    heat: 0,
    invuln: false,
    hullFraction: 1,
    mode: 'cruise',
    scale: TUNING.domeSize,
  };

  constructor(ctx: RenderContext) {
    this.object.name = 'wreck';
    this.crew = createShip(ctx);
    this.shards = new Mesh(
      shardGeometry(),
      new ShaderMaterial({
        name: 'wreck-shards',
        glslVersion: GLSL3,
        vertexShader: ctx.glsl(shardVert),
        fragmentShader: ctx.glsl(shardFrag),
        uniforms: {
          uAge: { value: 0 },
          uBrake: { value: TUNING.brake },
          uKey: { value: new Vector3(0, 1, 0) },
        },
        side: DoubleSide,
      }),
    );
    this.burst = new Mesh(
      new PlaneGeometry(2, 2),
      new RawShaderMaterial({
        name: 'wreck-burst',
        glslVersion: GLSL3,
        vertexShader: burstVert,
        fragmentShader: burstFrag,
        uniforms: {
          uAge: { value: 0 },
          uRadius: { value: TUNING.burstRadius },
          uGain: { value: ctx.quality.reducedFlashing ? TUNING.calmBurst : 1 },
        },
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    );
    keepCrewOnly(this.crew);
    this.capsule.add(this.crew.object);
    this.object.add(this.shards, this.burst, this.capsule);
    for (const o of [this.shards, this.burst]) o.frustumCulled = false;
  }

  /** `scale` is world units per ship radius. */
  update(age: number, scale: number, frame: BodyViewFrame, key: Vector3): void {
    this.shards.material.uniforms.uAge!.value = age;
    this.shards.material.uniforms.uKey!.value.copy(key);
    const { uAge, uRadius } = this.burst.material.uniforms;
    uAge!.value = age;
    uRadius!.value = TUNING.burstRadius * scale;
    const [sideways, up] = TUNING.domeVelocity;
    this.capsule.position.set(sideways * age, up * age, 0.6 * age);
    this.capsule.quaternion.setFromAxisAngle(this.spin, 0.35 + TUNING.domeSpin * age);
    this.crew.update(this.look, frame);
  }

  dispose(): void {
    this.object.removeFromParent();
    this.crew.dispose();
    for (const mesh of [this.shards, this.burst]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}

/** Reuses the real ship model: everything but the glass, its floor and the crew is switched off. */
function keepCrewOnly({ object }: ShipView): void {
  for (const name of ['outline', 'trail', 'sprites', 'shield']) {
    const part = object.getObjectByName(name);
    part?.parent?.remove(part);
    const { geometry, material } = (part ?? {}) as Partial<Mesh>;
    geometry?.dispose();
    (material as ShaderMaterial | undefined)?.dispose();
  }
  const hull = object.getObjectByName('hull') as Mesh | undefined;
  const index = hull?.geometry.index;
  const alien = hull?.geometry.getAttribute('aAlien') as BufferAttribute | undefined;
  if (!hull || !index || !alien) return;
  // The crew is the last thing in the model.
  let from = 0;
  while (from < index.count && alien.getX(index.getX(from)) < -0.5) from++;
  hull.geometry.setDrawRange(from, index.count - from);
}

/** A piece of the saucer's skin: a torn outline, bent like the disc it came from, with some thickness. */
export function plateGeometry(rng: Rng): BufferGeometry {
  const { corners, tear, bend, thickness, rings } = TUNING.plate;
  const outline = Array.from({ length: corners }, () => 1 - tear * rng.float());
  const position: number[] = [];
  const normal: number[] = [];
  const rim: number[] = [];
  const index: number[] = [];
  const add = (corner: number, ring: number, side: number, edge: boolean) => {
    const angle = (corner / corners) * 2 * Math.PI;
    const r = (ring / rings) * outline[corner % corners]!;
    const x = r * Math.cos(angle);
    const z = r * Math.sin(angle);
    position.push(x, -bend * r * r + (side * thickness) / 2, z);
    const n = edge
      ? unitOf(Math.cos(angle), 0, Math.sin(angle))
      : unitOf(2 * bend * x * side, side, 2 * bend * z * side);
    normal.push(...n);
    rim.push(ring / rings);
    return rim.length - 1;
  };
  const strip = (at: (corner: number, far: 0 | 1) => number) => {
    for (let c = 0; c < corners; c++) {
      const [a, b, d, e] = [at(c, 0), at(c + 1, 0), at(c, 1), at(c + 1, 1)];
      index.push(a, b, d, b, e, d);
    }
  };
  for (const side of [1, -1])
    for (let ring = 0; ring < rings; ring++) strip((c, far) => add(c, ring + far, side, false));
  strip((c, far) => add(c, rings, far ? 1 : -1, true));
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  geometry.setAttribute('aRim', new BufferAttribute(new Float32Array(rim), 1));
  geometry.setIndex(index);
  return geometry;
}

const unitOf = (x: number, y: number, z: number): [number, number, number] => {
  const length = Math.hypot(x, y, z);
  return [x / length, y / length, z / length];
};

function shardGeometry(): InstancedBufferGeometry {
  const rng = makeRng(TUNING.seed).fork('wreck');
  const shape = plateGeometry(rng);
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', shape.getAttribute('position'));
  geometry.setAttribute('normal', shape.getAttribute('normal'));
  geometry.setAttribute('aRim', shape.getAttribute('aRim'));
  geometry.setIndex(shape.index);
  const n = TUNING.shards;
  const flight = new Float32Array(n * 4);
  const spin = new Float32Array(n * 4);
  const look = new Float32Array(n * 4);
  const unit = new Vector3();
  const direction = () => {
    do unit.set(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1));
    while (unit.lengthSq() > 1 || unit.lengthSq() < 0.01);
    return unit.normalize();
  };
  for (let i = 0; i < n; i++) {
    const [small, large] = TUNING.size;
    const size = small + (large - small) * rng.float() ** 2.4;
    const [slow, fast] = TUNING.speed;
    // The disc breaks up mostly in its own plane; small pieces fly fastest.
    const d = direction();
    d.y *= 0.55;
    d.normalize();
    flight.set([d.x, d.y, d.z, slow + (fast - slow) * rng.float() * (small / size) ** 0.35], i * 4);
    const axis = direction();
    spin.set([axis.x, axis.y, axis.z, rng.range(...TUNING.spin)], i * 4);
    look.set([size, rng.float(), rng.range(0, 6), rng.range(...TUNING.stretch)], i * 4);
  }
  geometry.setAttribute('aFlight', new InstancedBufferAttribute(flight, 4));
  geometry.setAttribute('aSpin', new InstancedBufferAttribute(spin, 4));
  geometry.setAttribute('aLook', new InstancedBufferAttribute(look, 4));
  geometry.instanceCount = n;
  return geometry;
}
