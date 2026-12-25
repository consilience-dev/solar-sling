import { Vector3 } from 'three';
import { makeRng } from '@/core/prng';
import { momentum } from '@/sim';
import type { FlightPose } from './pose';

/** A small rock that bursts on the shell of a dodge flies apart in pieces. */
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

/** So many pieces there can be at once. */
export const MOST_PIECES = TUNING.pieces * TUNING.rocks;

/** Where the pieces are. `CourseRocks` draws them, of the same stone as the rock. */
export class Shards {
  private pieces: Piece[] = [];
  private readonly rng;
  private readonly at: momentum.Dir = [0, 0, 0];

  constructor(seed: number) {
    this.rng = makeRng(seed).fork('proto-flight-shards');
  }

  get list(): readonly Readonly<Piece>[] {
    return this.pieces;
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
    this.pieces = this.pieces.filter((k) => {
      k.age += dt;
      return k.age < k.life;
    });
    for (const k of this.pieces) k.p.addScaledVector(k.v, dt);
  }

  /** A piece is whole for most of its time, and then shrinks to nothing. */
  static sizeOf({ size, age, life }: Pick<Piece, 'size' | 'age' | 'life'>): number {
    return size * (1 - (age / life) ** 3);
  }

  clear(): void {
    this.pieces.length = 0;
  }
}
