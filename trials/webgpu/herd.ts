import {
  BufferGeometry,
  DataTexture,
  Float32BufferAttribute,
  FloatType,
  Group,
  IndirectStorageBufferAttribute,
  Matrix4,
  Mesh,
  NearestFilter,
  NodeMaterial,
  type PerspectiveCamera,
  RedFormat,
  StorageBufferAttribute,
  Vector4,
  type WebGPURenderer,
} from 'three/webgpu';
import { derive, makeRng } from '@/core/prng';
import { shared } from './common';
import { cutter } from './cut';
import { airOf, smooth } from './ground';
import { PLACE } from './place';
import {
  type Any,
  atomicAdd,
  atomicStore,
  attribute,
  Fn,
  If,
  instanceIndex,
  mix,
  screenCoordinate,
  storage,
  texture,
  uint,
  uniform,
  varyingProperty,
  vec3,
  vec4,
} from './tsl';
import herdText from './wgsl/herd.wgsl?raw';

const TUNING = {
  most: 24_000,
  first: 6000,
  perHerd: 250,
  /** m between two animals of a herd. */
  room: 8.5,
  /** The smallest and the largest animal. */
  size: [0.75, 1.45] as const,
  /** Homes of the first herds, m east and south, along the way that the round takes. */
  homes: [
    [170, 110],
    [-130, 300],
    [30, -40],
    [-420, 500],
    [-330, 170],
    [290, 330],
    [-620, 200],
    [-740, 620],
  ] as const,
  spread: 1050,
  /** Rings and sides of the body for each of the shapes. The first two have the same marks. */
  shapes: [
    { rings: 16, sides: 14, leg: 9, round: 7, neck: 12 },
    { rings: 16, sides: 11, leg: 5, round: 4, neck: 12 },
    { rings: 7, sides: 7, leg: 5, round: 4, neck: 5 },
    { rings: 3, sides: 4, leg: 3, round: 3, neck: 2 },
  ] as const,
  /** Up to here a shape is drawn, m, and over the last share of the way it gives way to the next, dot by dot. */
  reach: [110, 230, 620, 2600] as const,
  fade: 0.2,
  /** The coloured spots end before the shapes without them begin, m. */
  spots: [120, 185] as const,
};

const { part: piece, call } = cutter(herdText);
const patchAt = piece('patchAt');
const herdStep = call('herdStep', [piece('herdMiddle')]);
const herdKind = call('herdKind', [patchAt]);
const herdPoint = call('herdPoint', [patchAt, piece('step2')]);
const herdSkin = call('herdSkin');
const herdGives = call('herdGives');

type P3 = [number, number, number];

/** An animal's shape at rest: tubes, each point with the part it belongs to. */
function shape({ rings, sides, leg, round, neck }: (typeof TUNING.shapes)[number]): BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const part: number[] = [];
  const index: number[] = [];
  const tube = (
    count: number,
    around: number,
    at: (v: number) => { p: P3; rx: number; ry: number },
    own: (v: number, a: number) => [number, number, number, number],
  ) => {
    const base = position.length / 3;
    for (let j = 0; j <= count; j++) {
      const v = j / count;
      const { p, rx, ry } = at(v);
      const [before, after] = [at(Math.max(0, v - 0.02)), at(Math.min(1, v + 0.02))];
      const dir = [0, 1, 2].map((i) => after.p[i]! - before.p[i]!);
      const l = Math.hypot(...dir) || 1;
      const [, dy, dz] = dir.map((x) => x / l) as P3;
      const slope = (after.rx - before.rx) / l;
      for (let i = 0; i < around; i++) {
        const a = (i / around) * 2 * Math.PI;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        // The rings stand square to the tube, which runs in the plane of y and z.
        position.push(p[0] + c * rx, p[1] + s * ry * -dz, p[2] + s * ry * dy);
        const n = [c / rx, (s / ry) * -dz, (s / ry) * dy].map((x) => x * Math.min(rx, ry)) as P3;
        n[1] -= slope * dy;
        n[2] -= slope * dz;
        const m = Math.hypot(...n) || 1;
        normal.push(n[0] / m, n[1] / m, n[2] / m);
        part.push(...own(v, a));
      }
    }
    for (let j = 0; j < count; j++)
      for (let i = 0; i < around; i++) {
        const k = (i + 1) % around;
        const [p, q, r, s] = [j, j, j + 1, j + 1].map(
          (y, n) => base + y * around + (n & 1 ? k : i),
        ) as [...[number, number, number, number]];
        index.push(p, r, q, q, r, s);
      }
  };
  const bump = (v: number, power = 0.5) => Math.max(0.02, (4 * v * (1 - v)) ** power);
  // The body, from the chest at -z to the rump, with a high back.
  tube(
    rings,
    sides,
    (v) => ({
      p: [0, 0.16 * Math.sin(Math.PI * v) + 0.1 * (1 - v), -1.2 + 2.4 * v],
      rx: 0.46 * bump(v, 0.45) * (1.08 - 0.25 * v),
      ry: 0.56 * bump(v, 0.42) * (1.1 - 0.22 * v),
    }),
    (v, a) => {
      const spot = Math.abs(Math.sin(a) - 0.35) < 0.22 && v > 0.15 && v < 0.9 ? 1 : 0;
      return [0, 0, v, sides > 10 && Math.round(v * rings) % 3 === 1 ? spot * 0.8 : 0];
    },
  );
  // The neck rises and ends in a long, flat head.
  tube(
    neck,
    Math.max(3, sides - 4),
    (v) => {
      const bend = Math.min(1, v / 0.78);
      const y = 0.25 + 1.75 * Math.sin(bend * 1.25);
      const z = -0.95 - 0.95 * bend - (v > 0.78 ? 3.1 * (v - 0.78) : 0);
      const thick =
        v > 0.74 ? 0.19 * Math.max(0.12, 1 - ((v - 0.84) / 0.17) ** 2) + 0.02 : 0.29 - 0.2 * bend;
      return { p: [0, y - (v > 0.78 ? 1.1 * (v - 0.78) : 0), z], rx: thick * 0.85, ry: thick };
    },
    (v, a) => [2, 0, v, v > 0.8 && v < 0.93 && Math.abs(Math.cos(a)) > 0.8 ? 1.5 : 0],
  );
  tube(
    Math.max(2, neck >> 1),
    Math.max(3, round - 1),
    (v) => ({
      p: [0, 0.15 - 0.55 * v * v, 1.1 + 1.5 * v],
      rx: 0.14 * (1 - v) + 0.015,
      ry: 0.16 * (1 - v) + 0.015,
    }),
    (v) => [3, 0, v, neck > 10 && v > 0.8 ? 0.9 : 0],
  );
  // Legs are rings round a line that the shader bends.
  for (let i = 0; i < 4; i++) {
    const base = position.length / 3;
    for (let j = 0; j <= leg; j++) {
      const v = j / leg;
      const thick =
        0.05 +
        0.17 * Math.max(0, 1 - v * 2.3) ** 1.3 +
        0.035 * Math.exp(-(((v - 0.5) / 0.06) ** 2)) +
        (v > 0.97 ? 0.05 : 0);
      for (let k = 0; k < round; k++) {
        const a = (k / round) * 2 * Math.PI;
        position.push(thick * Math.cos(a), 0, thick * Math.sin(a));
        normal.push(Math.cos(a), 0, Math.sin(a));
        part.push(1, i, v, 0);
      }
    }
    for (let j = 0; j < leg; j++)
      for (let k = 0; k < round; k++) {
        const m = (k + 1) % round;
        const [p, q, r, s] = [
          base + j * round + k,
          base + j * round + m,
          base + (j + 1) * round + k,
          base + (j + 1) * round + m,
        ];
        index.push(p, q, r, q, s, r);
      }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  geometry.setAttribute('part', new Float32BufferAttribute(part, 4));
  geometry.setIndex(index);
  return geometry;
}

/** The y of the ground round the place as a picture, for whatever walks or drifts on it. */
export function patchTexture(): DataTexture {
  const { dots } = PLACE.patch;
  const map = new DataTexture(new Float32Array(dots * dots), dots, dots, RedFormat, FloatType);
  map.minFilter = map.magFilter = NearestFilter;
  map.needsUpdate = true;
  return map;
}

/** Thousands of animals. The graphics card moves them, chooses who is seen, and draws them. */
export class Herd {
  readonly object = new Group();
  readonly triangles: number[];
  private readonly passes: Any[];
  private readonly count = uniform(TUNING.first, 'uint');
  private readonly dt = uniform(0);
  private readonly see = uniform(new Matrix4());
  private readonly ship = uniform(new Vector4());

  constructor(map: DataTexture, sunShadow: Any) {
    const { most, perHerd, room, size, homes, spread, shapes } = TUNING;
    const rng = makeRng(derive(0, 'webgpu-herd'));
    const herds = Math.ceil(most / perHerd);
    const home = new Float32Array(herds * 4);
    for (let h = 0; h < herds; h++) {
      const fixed = homes[h];
      const x = fixed ? fixed[0] : rng.range(-spread, spread);
      const z = fixed ? fixed[1] : rng.range(-spread, spread);
      home.set(
        [x, z, rng.range(0, 6.28), rng.range(0.011, 0.02) * (rng.range(0, 1) < 0.5 ? -1 : 1)],
        4 * h,
      );
    }
    const a = new Float32Array(most * 4);
    const b = new Float32Array(most * 4);
    const slot = new Float32Array(most * 4);
    const wide = Math.ceil(Math.sqrt(perHerd * 1.3));
    for (let i = 0; i < most; i++) {
      const h = Math.floor(i / perHerd);
      const k = i % perHerd;
      // A loose crowd, longer than wide, with gaps in it.
      const row = Math.floor(k / wide);
      const sx = ((k % wide) - wide / 2 + (row & 1) / 2 + rng.range(-0.38, 0.38)) * room * 0.86;
      const sz = (row - perHerd / wide / 2 + rng.range(-0.38, 0.38)) * room * 1.3;
      slot.set([sx, sz, h, 0], 4 * i);
      const [hx, hz, ha] = [home[4 * h]!, home[4 * h + 1]!, home[4 * h + 2]!];
      a.set(
        [hx + 130 * Math.cos(ha) + sx, hz + 78 * Math.sin(2 * ha) + sz, rng.range(0, 6.28), 2],
        4 * i,
      );
      b.set([rng.range(0, 50), rng.range(size[0], size[1]), rng.range(0, 1), 0], 4 * i);
    }
    const buffer = (data: Float32Array) =>
      storage(new StorageBufferAttribute(data, 4), 'vec4', data.length / 4);
    const [stateA, stateB] = [buffer(a), buffer(b)];
    const [slots, homeAt] = [buffer(slot).toReadOnly(), buffer(home).toReadOnly()];
    const lists = storage(
      new StorageBufferAttribute(new Uint32Array(shapes.length * most), 1),
      'uint',
      shapes.length * most,
    );
    const geometries = shapes.map(shape);
    this.triangles = geometries.map((g) => g.index!.count / 3);
    const orders = new IndirectStorageBufferAttribute(
      new Uint32Array(geometries.flatMap((g) => [g.index!.count, 0, 0, 0, 0])),
      1,
    );
    const counts = storage(orders, 'uint', 5 * shapes.length).toAtomic();
    const ground = texture(map);
    const { step } = PLACE.patch;

    const move = Fn(() => {
      If(instanceIndex.lessThan(this.count), () => {
        const own = slots.element(instanceIndex);
        const next = herdStep({
          ...{ a: stateA.element(instanceIndex), b: stateB.element(instanceIndex), slot: own },
          ...{ home: homeAt.element(uint(own.z)), ship: this.ship, t: shared.time, dt: this.dt },
        }).toVar();
        stateA.element(instanceIndex).assign(next.element(0));
        stateB.element(instanceIndex).assign(next.element(1));
      });
    })().compute(most);
    const clear = Fn(() => {
      atomicStore(counts.element(instanceIndex.mul(5).add(1)), uint(0));
    })().compute(shapes.length, [shapes.length]);
    const choose = Fn(() => {
      If(instanceIndex.lessThan(this.count), () => {
        const kind = herdKind({
          ...{ a: stateA.element(instanceIndex), b: stateB.element(instanceIndex), map: ground },
          ...{ step, eye: shared.eye, see: this.see },
          ...{ reach: vec4(...TUNING.reach), fade: TUNING.fade },
        }).toVar();
        // Where one shape gives way to the next, an animal is in both lists.
        for (const which of [kind.x, kind.y])
          If(which.lessThan(uint(shapes.length)), () => {
            const n = atomicAdd(counts.element(which.mul(5).add(1)), uint(1)).toVar();
            lists.element(which.mul(most).add(n)).assign(instanceIndex);
          });
      });
    })().compute(most);
    this.passes = [move, clear, choose];

    geometries.forEach((geometry, kind) => {
      geometry.setIndirect(orders, kind * 20);
      const mesh = new Mesh(geometry, this.skin(kind, lists, stateA, stateB, ground, sunShadow));
      mesh.frustumCulled = false;
      mesh.castShadow = kind < 2;
      this.object.add(mesh);
    });
  }

  private skin(kind: number, lists: Any, stateA: Any, stateB: Any, ground: Any, sunShadow: Any) {
    const { most } = TUNING;
    const material = new NodeMaterial();
    material.name = `herd-${kind}`;
    const v = {
      normal: varyingProperty('vec3', 'hNormal'),
      more: varyingProperty('vec3', 'hMore'),
      rest: varyingProperty('vec3', 'hRest'),
      air: varyingProperty('vec3', 'hAir'),
      left: varyingProperty('vec3', 'hLeft'),
      at: varyingProperty('vec3', 'hAt'),
    };
    const rest = attribute('position', 'vec3');
    material.positionNode = Fn(() => {
      const who = lists
        .toReadOnly()
        .element(instanceIndex.add(kind * most))
        .toVar();
      const point = herdPoint({
        ...{
          a: stateA.toReadOnly().element(who),
          b: stateB.toReadOnly().element(who),
          map: ground,
        },
        ...{ step: PLACE.patch.step, eye: shared.eye, t: shared.time, rest },
        ...{ normal: attribute('normal', 'vec3'), part: attribute('part', 'vec4') },
      }).toVar();
      const here = point.element(0).toVar();
      const far = here.length();
      const air = airOf(shared.airEye, shared.sun, here.div(far), far.mul(0.001), 3).toVar();
      v.normal.assign(point.element(1));
      v.more.assign(point.element(2));
      v.rest.assign(rest);
      v.air.assign(air.element(0).mul(shared.light));
      v.left.assign(air.element(1));
      v.at.assign(here);
      return here;
    })();
    material.fragmentNode = Fn(() => {
      const far = v.at.length().toVar();
      const { reach, fade, spots } = TUNING;
      herdGives({
        ...{ dot0: screenCoordinate.xy, far, own: reach[kind]!, fade },
        before: kind > 0 ? reach[kind - 1]! : 0,
      }).toVar();
      const shade = kind < 2 ? mix(sunShadow.x, 1, smooth(150, 210, far)) : 1;
      const color = herdSkin({
        ...{ rest: v.rest, n0: v.normal, eye0: v.at.negate(), sun: shared.sun, shade, far },
        ...{ sunLight: shared.sunHere, skyLight: shared.skyHere, t: shared.time },
        more: vec3(v.more.xy, v.more.z.mul(smooth(spots[1], spots[0], far))),
      });
      return vec4(vec3(color).mul(v.left).add(v.air), far);
    })();
    return material;
  }

  get size(): number {
    return this.count.value;
  }
  set size(count: number) {
    this.count.value = Math.max(0, Math.min(TUNING.most, count));
  }

  /** `at` is the ship in the frame of the place, and `high` its height over the ground. */
  update(
    renderer: WebGPURenderer,
    camera: PerspectiveCamera,
    at: readonly number[],
    high: number,
    dt: number,
  ): void {
    this.object.visible = Math.hypot(at[0]!, at[2]!) < 9000 && high < 5000;
    if (!this.object.visible) return;
    this.dt.value = Math.min(dt, 0.05);
    this.ship.value.set(at[0], at[1], at[2], high);
    this.see.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    renderer.compute(this.passes);
  }
}
