import {
  Color,
  GLSL3,
  IcosahedronGeometry,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
  Vector3,
} from 'three';
import { makeRng } from '@/core/prng';
import { momentum } from '@/sim';
import { Instances } from '../cruise/marks';
import shardsFrag from './glsl/shards.frag.glsl?raw';
import shardsVert from './glsl/shards.vert.glsl?raw';
import type { FlightPose } from './pose';

/** A small rock that bursts on the shell of a dodge flies apart in pieces, glowing where it broke. */
const TUNING = {
  pieces: 36,
  /** So many rocks can be flying apart at once. */
  rocks: 4,
  /** Size of a piece as a share of the rock's radius, and how long it is there, s. */
  size: [0.08, 0.26] as const,
  life: [0.7, 1.5] as const,
  /** Away from the middle, cu/s, and the share of the ship's own velocity that they are knocked on with. */
  speed: [30, 95] as const,
  knock: 0.35,
  /** Turns, rad/s. */
  spin: 7,
  rock: new Color('#8d6a5c'),
};

interface Piece {
  p: Vector3;
  v: Vector3;
  axis: Vector3;
  size: number;
  spin: number;
  life: number;
  age: number;
}

export class Shards {
  readonly object: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private pieces: Piece[] = [];
  private readonly pool: Instances;
  private readonly rng;
  private readonly at: momentum.Dir = [0, 0, 0];

  constructor(seed: number) {
    this.rng = makeRng(seed).fork('proto-flight-shards');
    const { pieces, rocks, rock } = TUNING;
    const shape = new IcosahedronGeometry(1, 0);
    const geometry = new InstancedBufferGeometry();
    for (const key of ['position', 'normal']) geometry.setAttribute(key, shape.getAttribute(key));
    this.pool = new Instances(geometry, pieces * rocks, { iPlace: 4, iTurn: 4, iAge: 1 });
    this.object = new Mesh(
      geometry,
      new ShaderMaterial({
        ...{ glslVersion: GLSL3, vertexShader: shardsVert, fragmentShader: shardsFrag },
        uniforms: { uRock: { value: rock } },
      }),
    );
    this.object.name = 'shards';
    this.object.frustumCulled = false;
    this.object.visible = false;
  }

  /** Breaks a rock where it is now. */
  burst(rock: momentum.FlightRock, pose: FlightPose): void {
    const { pieces, rocks, size, life, speed, knock, spin } = TUNING;
    const { rng } = this;
    const [x, y, z] = momentum.rockAt(rock, pose.t, this.at);
    if (this.pieces.length >= pieces * rocks) this.pieces.splice(0, pieces);
    const way = () => new Vector3(rng.normal(), rng.normal(), rng.normal()).normalize();
    for (let i = 0; i < pieces; i++) {
      const out = way();
      const share = Math.cbrt(rng.float());
      this.pieces.push({
        p: new Vector3(x, y, -z).addScaledVector(out, 0.8 * share * rock.radius),
        v: pose.velocity
          .clone()
          .multiplyScalar(knock)
          .addScaledVector(out, rng.range(...speed)),
        axis: way(),
        size: rock.radius * rng.range(...size),
        spin: rng.range(-spin, spin),
        life: rng.range(...life),
        age: 0,
      });
    }
  }

  update(dt: number): void {
    const { pool, object } = this;
    pool.count = 0;
    this.pieces = this.pieces.filter((k) => {
      k.age += dt;
      return k.age < k.life;
    });
    for (const k of this.pieces) {
      k.p.addScaledVector(k.v, dt);
      const i = pool.next();
      if (i < 0) break;
      const done = k.age / k.life;
      pool.array(0).set([k.p.x, k.p.y, k.p.z, k.size * (1 - done ** 3)], i * 4);
      pool.array(1).set([k.axis.x, k.axis.y, k.axis.z, k.spin * k.age], i * 4);
      pool.array(2)[i] = done;
    }
    object.visible = pool.count > 0;
    pool.upload();
  }

  clear(): void {
    this.pieces.length = 0;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
