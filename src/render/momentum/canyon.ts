import {
  BackSide,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  GLSL3,
  Group,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  Vector4,
} from 'three';
import type { momentum } from '@/sim';
import type { LightInfo, RenderContext } from '../core/types';
import { CanyonLight, type Ground, isOpen } from './canyon-light';
import rockFrag from './glsl/canyon-rock.frag.glsl?raw';
import rockVert from './glsl/canyon-rock.vert.glsl?raw';
import skyFrag from './glsl/canyon-sky.frag.glsl?raw';
import skyVert from './glsl/canyon-sky.vert.glsl?raw';
import { placeOn } from './hulls';
import type { Floor } from './landmark-world';

/**
 * A canyon on Mars, shortly after sunrise. The rock stands where the surfaces of the course are, or up to a few cu
 * behind them, never before them. Its light is worked out once, when the course is loaded.
 */
const TUNING = {
  /** The size of one piece of rock, cu: up a wall, along it, and on level ground. */
  grid: { up: 15, along: 15, level: 26, plain: 150 },
  /** How far the rock falls back behind the face that a ship meets, cu, in big and small folds. */
  folds: { deep: 9, wide: 95, fine: 31 },
  /** The floor goes on so far under the walls, and a ledge into them. */
  under: 14,
  /** The plain goes on this far past the course, cu, to where the haze has hidden it. */
  plain: 52_000,
  sun: new Color(1, 0.6, 0.34),
  sunlight: 3.8,
  /** Its light on the ship. */
  shine: 1.6,
  sky: new Color(0.3, 0.36, 0.62),
  haze: new Color(0.95, 0.5, 0.27),
  shade: new Color(0.02, 0.012, 0.035),
  /** The most strips that the shader can cut out of a level piece. */
  most: 16,
  dome: 50_000,
  /** So wide that the view counts the ground as down, rad. The world is as large as Mars, 3,390 km. */
  down: Math.PI,
  world: 680_000,
};

type Surface = momentum.FlightSurface;

/** Smooth noise of a place, -1 to 1. */
function folds(x: number, y: number, z: number): number {
  const { wide, fine } = TUNING.folds;
  const wave = (s: number, a: number) =>
    Math.sin(x / s + a + 1.7 * Math.sin(z / (s * 1.9) + a)) *
    Math.sin(z / s - a + 1.3 * Math.sin(x / (s * 2.3) - a + y / (s * 6)));
  return 0.6 * wave(wide / 2.4, 0.7) + 0.4 * wave(fine / 2.4, 2.9);
}

class Builder {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  /** Sun, sky, and what it is: 0 rock face, 1 level ground, 2 the plain, 3 inside the tunnel. */
  readonly light: number[] = [];
  readonly index: number[] = [];

  /** A sheet of pieces. `at` gives a place in leg axes, its light, or null where there is nothing to draw. */
  sheet(
    across: number,
    down: number,
    kind: number,
    at: (u: number, v: number) => { p: momentum.FlightPickup; out: momentum.Dir },
    light: (p: momentum.FlightPickup, out: momentum.Dir) => [sun: number, sky: number],
    isNeeded: (corners: momentum.FlightPickup[]) => boolean = () => true,
  ): void {
    const first = this.position.length / 3;
    const places: momentum.FlightPickup[] = [];
    const outs: momentum.Dir[] = [];
    for (let j = 0; j <= down; j++)
      for (let i = 0; i <= across; i++) {
        const { p, out } = at(i / across, j / down);
        places.push(p);
        outs.push(out);
      }
    const of = (i: number, j: number) => j * (across + 1) + i;
    for (let j = 0; j <= down; j++)
      for (let i = 0; i <= across; i++) {
        const n = of(i, j);
        const p = places[n]!;
        // From the neighbours, so that the folds show, on the side of the face.
        const a = places[of(Math.min(across, i + 1), j)]!;
        const b = places[of(Math.max(0, i - 1), j)]!;
        const c = places[of(i, Math.min(down, j + 1))]!;
        const d = places[of(i, Math.max(0, j - 1))]!;
        const [ux, uy, uz] = [a.x - b.x, a.y - b.y, a.z - b.z];
        const [vx, vy, vz] = [c.x - d.x, c.y - d.y, c.z - d.z];
        let normal: momentum.Dir = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
        const out = outs[n]!;
        const side = Math.sign(normal[0] * out[0] + normal[1] * out[1] + normal[2] * out[2]) || 1;
        const long = side * (Math.hypot(...normal) || 1);
        normal = normal.map((v) => v / long) as momentum.Dir;
        this.position.push(p.x, p.y, -p.z);
        this.normal.push(normal[0], normal[1], -normal[2]);
        this.light.push(...light(p, out), kind);
      }
    for (let j = 0; j < down; j++)
      for (let i = 0; i < across; i++) {
        const [a, b, c, d] = [of(i, j), of(i + 1, j), of(i, j + 1), of(i + 1, j + 1)];
        if (!isNeeded([a, b, c, d].map((k) => places[k]!))) continue;
        this.index.push(...[a, b, c, b, d, c].map((k) => first + k));
      }
  }
}

const KIND = { face: 0, level: 1, plain: 2, tunnel: 3 };

function rockOf(leg: momentum.FlightLeg, ground: Ground, light: CanyonLight): Builder {
  const { grid, folds: fold, under } = TUNING;
  const build = new Builder();
  const lit = (p: momentum.FlightPickup, out: momentum.Dir): [number, number] => {
    // Seen from just off the face, or every place would lie in its own shadow.
    const [x, y, z] = [p.x + out[0] * 14, p.y + out[1] * 3, p.z + out[2] * 14];
    return [light.sunAt(x, y, z), light.skyAt(x, y, z)];
  };
  const rock = leg.surfaces?.filter(({ look }) => look === 'rock') ?? [];
  const isPlain = ({ normal, length }: Surface) => normal[1] > 0.5 && length > 2000;
  for (const surface of rock) {
    if (isPlain(surface)) continue;
    const { length, width, bend, normal, openings } = surface;
    const isLevel = Math.abs(normal[1]) > 0.5;
    if (isLevel && bend) {
      // The tunnel. It has a light of its own.
      build.sheet(
        40,
        Math.ceil(width / grid.along),
        KIND.tunnel,
        (u, v) => {
          const { at, out } = placeOn(surface, (u - 0.5) * length, (v - 0.5) * width, 0);
          return { p: at, out };
        },
        (p) => {
          const { x, z } = surface;
          return [0, 1 - Math.min(1, (width / 2 - Math.hypot(p.x - x, p.z - z)) / 160)];
        },
      );
      continue;
    }
    const step = isLevel ? grid.level : grid.along;
    build.sheet(
      Math.max(1, Math.ceil(length / step)),
      Math.max(1, Math.ceil(width / (isLevel ? step : grid.up))),
      isLevel ? KIND.level : KIND.face,
      (u, v) => {
        const far = (u - 0.5) * length;
        const beside = (v - 0.5) * width;
        const { at, out } = placeOn(surface, far, beside, 0);
        if (isLevel || openings) return { p: at, out };
        const back = fold.deep * (0.5 + 0.5 * folds(at.x, at.y, at.z));
        return {
          p: { x: at.x - out[0] * back, y: at.y, z: at.z - out[2] * back },
          out,
        };
      },
      lit,
    );
  }
  // The floor lies under every opening, and the ledge under those over it, but for what is open below.
  const strips = (openings: Ground['low'], y: number, below: Ground['low'] | null) => {
    for (const opening of openings) {
      const { length, width, bend, way } = opening;
      const isDisc = bend !== undefined && bend <= width / 2;
      build.sheet(
        Math.ceil((isDisc ? 2 * width : length) / grid.level),
        Math.ceil(width / grid.level),
        KIND.level,
        (u, v) => {
          const wide = isDisc ? (width + under) * v : (v - 0.5) * (width + 2 * under);
          const [fx, fz] = [way[0], way[2]];
          let [far, side] = [(u - 0.5) * length, wide];
          if (bend !== undefined) {
            const angle = isDisc ? (u - 0.5) * 2 * Math.PI : ((u - 0.5) * length) / bend;
            const away = isDisc ? wide : bend + wide;
            [far, side] = [away * Math.cos(angle), away * Math.sin(angle)];
          }
          return {
            p: { x: opening.x + fx * far + fz * side, y, z: opening.z + fz * far - fx * side },
            out: [0, 1, 0],
          };
        },
        lit,
        // A piece may lie across an edge even with all corners inside, but never by more than the overhang hides.
        (corners) => !below || !corners.every(({ x, z }) => isOpen(below, x, z)),
      );
    }
  };
  strips(ground.low, ground.floor, null);
  strips(ground.high, ground.ledge, ground.low);
  const plain = rock.filter(isPlain).find(({ y }) => y === ground.rim);
  if (plain) {
    const [w, l] = [plain.width, plain.length];
    const full = (): [number, number] => [1, 1];
    // Fine over the course, and a few huge pieces out to the horizon.
    const reach = (f: number, long: number) => {
      const t = 2 * f - 1;
      const inner = 0.8;
      if (Math.abs(t) <= inner) return (t / inner) * (long / 2);
      const past = (Math.abs(t) - inner) / (1 - inner);
      return Math.sign(t) * (long / 2 + TUNING.plain * past ** 3);
    };
    const cells = (long: number) => 10 * Math.ceil(long / grid.plain / 8);
    build.sheet(
      cells(w),
      cells(l),
      KIND.plain,
      (u, v) => ({
        p: { x: plain.x + reach(u, w), y: ground.rim, z: plain.z + reach(v, l) },
        out: [0, 1, 0],
      }),
      full,
    );
  }
  return build;
}

/** Where the tunnel begins and ends, in the picture's axes, with its radius. */
function mouthsOf(leg: momentum.FlightLeg): Vector4[] {
  const holes = leg.surfaces?.flatMap(({ openings, normal }) =>
    normal[1] === 0 ? (openings ?? []) : [],
  );
  return [0, 1].map((i) => {
    const hole = holes?.[i];
    return hole ? new Vector4(hole.x, hole.y, -hole.z, hole.width) : new Vector4();
  });
}

export class Canyon {
  readonly object = new Group();
  /** What the darkest parts of the picture lean toward. */
  readonly shade = TUNING.shade;
  private readonly light: CanyonLight;
  private readonly rock: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly dome: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly ship = new Vector3();
  private readonly floor: Floor;
  private readonly shine: LightInfo;
  private seen = 1;

  constructor(ctx: RenderContext, leg: momentum.FlightLeg, ground: Ground) {
    const { rim, ledge, floor, sun, low, high } = ground;
    const { most, world, down } = TUNING;
    this.light = new CanyonLight(ground);
    const build = rockOf(leg, ground, this.light);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(build.position, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(build.normal, 3));
    geometry.setAttribute('aLight', new Float32BufferAttribute(build.light, 3));
    geometry.setIndex(build.index);
    const places = (from: Ground['low']) =>
      Array.from({ length: most }, (_, i) => {
        const o = from[i];
        return o ? new Vector4(o.x, o.z, o.way[0], o.way[2]) : new Vector4();
      });
    const sizes = (from: Ground['low']) =>
      Array.from({ length: most }, (_, i) => {
        const o = from[i];
        return o
          ? new Vector4(o.length / 2, o.width / 2, o.bend ?? 0, o.length / 2 / (o.bend || 1))
          : new Vector4(-1, -1, 0, 0);
      });
    if (Math.max(low.length, high.length) > most) throw new Error('Too many openings to draw');
    const toSun = new Vector3(sun[0], sun[1], -sun[2]);
    const defines = { MOST: most };
    const uniforms = {
      uTime: ctx.shared.uTime,
      uShip: { value: this.ship },
      uSun: { value: toSun },
      uSunColor: { value: TUNING.sun.clone().multiplyScalar(TUNING.sunlight) },
      uSkyColor: { value: TUNING.sky },
      uHaze: { value: TUNING.haze },
      uHeights: { value: new Vector3(rim, ledge, floor) },
      uLowAt: { value: places(low) },
      uLowSize: { value: sizes(low) },
      uHighAt: { value: places(high) },
      uHighSize: { value: sizes(high) },
      uMouths: { value: mouthsOf(leg) },
    };

    this.rock = new Mesh(
      geometry,
      new ShaderMaterial({
        ...{ name: 'canyon-rock', glslVersion: GLSL3 },
        ...{ vertexShader: rockVert, fragmentShader: ctx.glsl(rockFrag) },
        ...{ uniforms, defines, side: DoubleSide },
      }),
    );
    this.rock.name = 'canyon-rock';
    this.rock.frustumCulled = false;
    this.dome = new Mesh(
      new SphereGeometry(TUNING.dome, 32, 20),
      new ShaderMaterial({
        ...{ name: 'canyon-sky', glslVersion: GLSL3 },
        ...{ vertexShader: skyVert, fragmentShader: ctx.glsl(skyFrag) },
        ...{ uniforms, side: BackSide, depthWrite: false },
      }),
    );
    this.dome.name = 'canyon-sky';
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -100;
    this.object.add(this.rock, this.dome);
    this.floor = {
      middle: new Vector3(0, -world, 0),
      radius: world + floor,
      width: down,
      isGround: true,
    };
    this.shine = {
      position: toSun.clone().multiplyScalar(TUNING.dome),
      ...{ color: TUNING.sun, intensity: 0, radius: 1 },
    };
  }

  /** What is down. It is the ground everywhere. */
  floorAt(): Floor {
    return this.floor;
  }

  update(ship: Vector3, eye: Vector3, dt: number): void {
    this.ship.copy(ship);
    this.dome.position.copy(eye);
    const seen = this.light.sunAt(ship.x, ship.y, -ship.z);
    this.seen += (seen - this.seen) * (dt > 0 ? 1 - Math.exp(-6 * dt) : 1);
  }

  lightOn(): LightInfo {
    this.shine.intensity = TUNING.shine * this.seen;
    return this.shine;
  }

  dispose(): void {
    this.object.removeFromParent();
    for (const mesh of [this.rock, this.dome]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
