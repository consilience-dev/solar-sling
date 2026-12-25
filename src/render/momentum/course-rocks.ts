import { Color, type PerspectiveCamera, Vector3 } from 'three';
import { makeRng } from '@/core/prng';
import { momentum } from '@/sim';
import {
  createRocks,
  PER_ROCK,
  type RingLight,
  type Rocks,
  type Rows,
  type SetSpec,
  type ShadeSpec,
} from '../celestial/rocks';
import type { LightInfo, RenderContext } from '../core/types';
import { giantsOf, largeStones, type RingStone, type RubbleRing, ringsOf, stoneAt } from './giants';
import { bodyContext } from './leaving';
import type { FlightPose } from './pose';
import type { Scars } from './scars';
import { MOST_PIECES, Shards } from './shards';
import { drawnRocks } from './stand-in';

type FlightLeg = momentum.FlightLeg;

/** One set for all: a rock of a course is large, or it could not be hit. */
export const STONES = {
  ...{ shapes: 5, size: 512, fine: 128, craters: 120, kind: 'round' },
} as const satisfies SetSpec;

/**
 * The rocks of a course that have no other picture, the big ones to find the way by among them: stone that tumbles in
 * the light of the strongest star, with shadows on each other. The big ones stand still. Each is drawn as large as the
 * ball that a ship hits, and where that ball is. A plain one that breaks flies apart in pieces of the same stone.
 */
const TUNING = {
  /** The nearer shadows of a course are as wide as its gaps. */
  shade: { size: 2048, half: [260, 1500], every: [1, 3] } satisfies ShadeSpec,
  /** For the lowest quality. */
  small: { size: 1024, half: [260, 1500], every: [2, 6] } satisfies ShadeSpec,
  /** Turning, rad/s. */
  spin: [0.06, 0.32],
  /** How bright each is of itself. */
  bright: [0.8, 1.12],
  colors: { low: '#2e2722', high: '#a08c78', dust: '#8a6f58' },
  /** Without a star: as on the ship, from above on the left. */
  sun: { way: [-0.6, 0.65, 0.35], color: [1, 0.92, 0.82], bright: 1.65, warmth: 5600 },
  /** A star's light on stone is this much paler than the star. */
  pale: 0.35,
  /** Dim light from the other side and from all round, so that a dark side is still seen as a rock. */
  back: { color: '#5b8dff', bright: 0.6 },
  sky: { up: [0.055, 0.075, 0.15], down: [0.06, 0.04, 0.085] },
  ring: { gain: 1.1, reach: 45 },
  /**
   * A rock that has passed the ship shrinks before it can cover the camera: within this many of its own radii, and
   * over so many cu behind the ship.
   */
  passed: { radii: 2.2, over: 20 },
  /** The ship's shadow: how wide it is, cu, and how high for its width. */
  hull: { radius: 5, flat: 0.3 },
} as const;

const WHITE = new Color(1, 1, 1);

interface Own {
  /** Which rock of the course, or a stone of a ring, which nothing hits. */
  index: number;
  stone?: readonly [RubbleRing, RingStone];
  isGiant: boolean;
  axis: Vector3;
  rate: number;
  turn: number;
}

/** Where the rocks of a course are at a time, in world axes. */
export class CourseRows implements Rows {
  readonly count: number;
  /** So many of them are whole. */
  readonly whole: number;
  readonly data: Float32Array;
  /** The ship, if there is one that the camera looks at. */
  readonly ship = new Vector3();
  hasShip = false;
  /** 1 for each rock of the course that is gone. */
  gone: ArrayLike<number> = [];
  /** The pieces of broken rocks, if any can break. They come last. */
  readonly shards: Shards | null;
  private readonly own: Own[];
  private readonly at: momentum.Dir = [0, 0, 0];
  private readonly place = new Vector3();

  constructor(
    private readonly leg: FlightLeg,
    shapes: number,
  ) {
    const drawn = drawnRocks(leg);
    const rng = makeRng(leg.seed).fork('course-rocks');
    const { spin, bright } = TUNING;
    const giants = new Set(giantsOf(leg).flatMap(({ rocks }) => rocks));
    const own = (index: number, isGiant = false): Own => ({
      ...{ index, isGiant },
      axis: new Vector3(rng.normal(), rng.normal(), rng.normal() + 0.01).normalize(),
      rate: isGiant ? 0 : rng.range(...spin) * (rng.chance(0.5) ? 1 : -1),
      turn: rng.range(0, 2 * Math.PI),
    });
    this.own = leg.rocks.flatMap((_, index) =>
      giants.has(index) ? own(index, true) : drawn.has(index) ? [] : own(index),
    );
    for (const ring of ringsOf(leg))
      for (const stone of largeStones(rng, ring.radius))
        this.own.push({ ...own(-1), stone: [ring, stone] });
    this.shards = leg.rocks.some((_, i) => !drawn.has(i)) ? new Shards(leg.seed) : null;
    this.whole = this.own.length;
    this.count = this.whole + (this.shards ? MOST_PIECES : 0);
    this.data = new Float32Array(this.count * PER_ROCK);
    for (let i = 0; i < this.count; i++) {
      const isMarked = this.own[i]?.isGiant ? 1 : 0;
      const look = [rng.int(0, shapes - 1), rng.float(), rng.range(...bright), isMarked];
      this.data.set(look, i * PER_ROCK + 8);
    }
  }

  update(ex: number, ey: number, ez: number, time: number): void {
    const { own, whole, leg, gone, at } = this;
    own.forEach(({ index, isGiant, stone, axis, rate, turn }, i) => {
      const { place } = this;
      let size: number;
      if (stone) {
        stoneAt(...stone, time, place);
        size = stone[1].size;
      } else {
        const rock = leg.rocks[index]!;
        const [x, y, away] = momentum.rockAt(rock, time, at);
        place.set(x, y, -away);
        size = rock.radius;
        // A big one stays where it is, whatever hits it.
        if (!isGiant) size *= gone[index] ? 0 : this.room(place, rock.radius, ex, ey, ez);
      }
      this.put(i, place, size, axis, turn + rate * time);
    });
    if (!this.shards) return;
    const { list } = this.shards;
    for (let i = 0; i < MOST_PIECES; i++) {
      const piece = list[i];
      const row = whole + i;
      if (!piece) {
        this.data[row * PER_ROCK + 3] = 0;
        continue;
      }
      const size = Shards.sizeOf(piece) * this.room(piece.p, piece.size, ex, ey, ez);
      this.put(row, piece.p, size, piece.axis, piece.spin * piece.age);
    }
  }

  private put(row: number, { x, y, z }: Vector3, size: number, axis: Vector3, turn: number) {
    const s = Math.sin(0.5 * turn);
    this.data.set(
      [x, y, z, size, axis.x * s, axis.y * s, axis.z * s, Math.cos(0.5 * turn)],
      row * PER_ROCK,
    );
  }

  /** What is left of a rock that is between the camera and the ship. */
  private room({ x, y, z }: Vector3, radius: number, ex: number, ey: number, ez: number): number {
    if (!this.hasShip) return 1;
    const { ship } = this;
    const { radii, over } = TUNING.passed;
    const [dx, dy, dz] = [ship.x - ex, ship.y - ey, ship.z - ez];
    const past = (x - ship.x) * dx + (y - ship.y) * dy + (z - ship.z) * dz;
    if (past >= 0) return 1;
    const behind = -past / Math.max(1e-6, Math.hypot(dx, dy, dz));
    const near = Math.min(1, Math.hypot(x - ex, y - ey, z - ez) / (radii * radius));
    return 1 - (1 - near) * Math.min(1, behind / over);
  }
}

export class CourseRocks {
  private readonly toSun = new Vector3();
  private readonly toBack = new Vector3();
  private readonly at = new Vector3();
  private readonly sun: Color;
  private time = 0;

  private constructor(
    private readonly ctx: RenderContext,
    private readonly rocks: Rocks,
    private readonly rows: CourseRows,
    light: { sun: Color },
  ) {
    this.sun = light.sun;
    this.shine();
  }

  /** Null for a course with no such rocks. */
  static async load(
    ctx: RenderContext,
    leg: FlightLeg,
    { uniforms, defines }: Scars,
  ): Promise<CourseRocks | null> {
    const { shade, small, back, sky, ring, colors, sun } = TUNING;
    const rows = new CourseRows(leg, STONES.shapes);
    if (rows.count === 0) return null;
    const light = {
      ...{ toSun: new Vector3(...sun.way), sun: new Color(), sunK: sun.warmth },
      toBack: new Vector3(...sun.way).negate(),
      back: new Color(back.color).multiplyScalar(back.bright),
      ...{ skyUp: new Color(...sky.up), skyDown: new Color(...sky.down) },
    };
    // They stand where they are hit, in their own colours, however fast the stream is.
    const rocks = await createRocks(bodyContext(ctx).ctx, {
      ...{ field: rows, sets: [STONES], light, ringReach: ring.reach, isPlain: true },
      marks: { chunk: 'scars', uniforms, defines },
      shade: ctx.quality.tier === 'low' ? small : shade,
      colors: {
        low: new Color(colors.low),
        high: new Color(colors.high),
        dust: new Color(colors.dust),
      },
      rest: () => new Promise((go) => setTimeout(go)),
    });
    return new CourseRocks(ctx, rocks, rows, light);
  }

  get object() {
    return this.rocks.object;
  }

  /** Breaks a rock into pieces. */
  burst(rock: momentum.FlightRock, pose: FlightPose): void {
    this.rows.shards?.burst(rock, pose);
  }

  /** No more pieces. */
  clear(): void {
    this.rows.shards?.clear();
  }

  /** `star` is the strongest light on the ship, and `gone` says which rocks of the course are. */
  update(
    camera: PerspectiveCamera,
    pose: FlightPose,
    gone: ArrayLike<number>,
    star: LightInfo | undefined,
    rings: readonly RingLight[],
    dt: number,
  ): void {
    const { rocks, rows, ctx } = this;
    const { ring, hull } = TUNING;
    rows.gone = gone;
    rows.shards?.update(dt);
    rows.ship.copy(pose.position);
    rows.hasShip = true;
    this.shine(star, camera);
    rocks.setLight(ctx.quality.tier === 'low');
    rocks.setRings(rings.map((one) => ({ ...one, gain: one.gain * ring.gain })));
    rocks.setShip(pose.position, pose.up, hull.radius, hull.flat);
    rocks.update(camera, pose.t, ctx.shared.uResolution.value.y);
    this.time = pose.t;
  }

  /** All of them as they were last, for a camera that another view moves. */
  seenBy(camera: PerspectiveCamera): void {
    this.rocks.update(camera, this.time, this.ctx.shared.uResolution.value.y, true);
  }

  private shine(star?: LightInfo, camera?: PerspectiveCamera): void {
    const { sun, pale } = TUNING;
    if (star && camera) {
      const { r, g, b } = star.color;
      const most = Math.max(r, g, b, 1e-3);
      this.toSun.copy(star.position).sub(this.at.setFromMatrixPosition(camera.matrixWorld));
      this.sun.setRGB(r / most, g / most, b / most).lerp(WHITE, pale);
    } else {
      this.toSun.set(...sun.way);
      this.sun.setRGB(...sun.color);
    }
    this.sun.multiplyScalar(sun.bright);
    this.toBack.copy(this.toSun).negate();
    this.rocks.setSun(this.toSun, this.toBack, star?.position ?? null);
  }

  /** Draws the shadows, before the frame. */
  prepare(): void {
    this.rocks.prepare();
  }

  contextRestored(): void {
    this.rocks.contextRestored();
  }

  stats() {
    return this.rocks.stats();
  }

  dispose(): void {
    this.rocks.object.removeFromParent();
    this.rocks.dispose();
  }
}
