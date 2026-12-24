import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  IndirectStorageBufferAttribute,
  Matrix4,
  Mesh,
  NodeMaterial,
  type PerspectiveCamera,
  StorageBufferAttribute,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
import { derive, makeRng } from '@/core/prng';
import { TILE } from '@/sim/ground';
import { shared } from './common';
import { airOf, f32Of, type GroundDraw, smooth } from './ground';
import { PIECES, type Pieces, POINTS } from './pieces';
import type { Vec } from './place';
import {
  type Any,
  atomicAdd,
  atomicStore,
  attribute,
  Fn,
  floatBitsToUint,
  If,
  instanceIndex,
  mix,
  sampler,
  storage,
  texture,
  uint,
  uniform,
  varyingProperty,
  vec3,
  vec4,
  wgslFn,
} from './tsl';

/** Kinds of stones: the steps of the pieces they stand on, m, how many on each, their size, and how far one sees them. */
const KINDS = [
  { cell: 4.4, each: 90, size: [1.7, 6.5], far: 1500, detail: 3 },
  { cell: 1.1, each: 110, size: [0.45, 1.7], far: 330, detail: 2 },
  { cell: 0.55, each: 170, size: [0.14, 0.5], far: 85, detail: 1 },
] as const;
const TUNING = {
  pieces: 90,
  /** Pixels from a stone's middle to its skin: above the first it gets its fine shape, below the second it is left out. */
  fine: 16,
  least: 0.35,
  /** The cut of the plain shape. */
  plain: 1,
};

const pick = wgslFn(`fn pick(seed: u32, k: u32) -> vec4u {
  var s = vec4u(seed, k, seed ^ (k * 2654435769u), seed + k * 40503u) * 1664525u + 1013904223u;
  s.x += s.y * s.w; s.y += s.z * s.x; s.z += s.x * s.y; s.w += s.y * s.z;
  s = s ^ (s >> vec4u(16u));
  s.x += s.y * s.w; s.y += s.z * s.x; s.z += s.x * s.y; s.w += s.y * s.z;
  return s;
}`);
/** How big a stone is, or 0 where none lies. */
const stoneSize =
  wgslFn(`fn stoneSize(at: vec3f, lot: vec4u, small: f32, big: f32, far: f32, p: vec3f) -> f32 {
  let r = vec4f(lot >> vec4u(8u)) / 16777215.0;
  let r2 = vec4f(lot & vec4u(255u)) / 255.0;
  // Few are big, and they lie in fields with bare ground between them.
  var size = small + (big - small) * pow(r.x, 5.0);
  let field = sin(p.x * 0.043 + 2.0 * sin(p.z * 0.021)) * sin(p.z * 0.037 + 1.3 * sin(p.x * 0.017));
  size *= smoothstep(-0.15, 0.25, field + 0.75 * (r2.w - 0.45));
  return size * (1.0 - smoothstep(0.45, 1.0, length(at) / (far * (0.35 + 0.65 * r.x))));
}`);
/** Which shape a stone gets, 0 the fine one and 1 the plain one, or 2 for none. */
const stoneKind =
  wgslFn(`fn stoneKind(at: vec3f, size: f32, see: mat4x4f, pixel: f32, fine: f32, least: f32) -> u32 {
  let wide = size / (max(length(at), 0.1) * pixel);
  if (wide < least) { return 2u; }
  let p = see * vec4f(at, 1.0);
  // Room for the shadow of a stone that is itself out of sight.
  let room = 5.0 * size + 2.0;
  if (p.w < -room || abs(p.x) > p.w + room * see[0][0] + room || abs(p.y) > p.w + room * 2.0 + room) { return 2u; }
  return select(1u, 0u, wide > fine);
}`);
const stone =
  wgslFn(`fn stone(at: vec3f, up: vec3f, size: f32, lot: vec4u, rest: vec3f, rest2: vec3f, normal: vec3f, normal2: vec3f) -> mat3x3f {
  let r = vec4f(lot >> vec4u(8u)) / 16777215.0;
  let r2 = vec4f(lot & vec4u(255u)) / 255.0;
  let a = r.y * 6.2831853;
  let c = cos(a); let s = sin(a);
  let stretch = vec3f(0.75 + 0.5 * r2.x, 0.55 + 0.35 * r2.y, 0.75 + 0.5 * r2.z);
  let kind = smoothstep(0.2, 0.8, r.z);
  let q = mix(rest, rest2, kind) * stretch;
  let n = normalize(mix(normal, normal2, kind) / stretch);
  let turned = vec3f(q.x * c - q.z * s, q.y, q.x * s + q.z * c);
  let face = vec3f(n.x * c - n.z * s, n.y, n.x * s + n.z * c);
  return mat3x3f(at + size * turned + up * size * 0.16, face, vec3f(size, r.w, q.y));
}`);
const stoneSkin =
  wgslFn(`fn stoneSkin(map: texture_2d_array<f32>, grain: sampler, n0: vec3f, p: vec3f, eye0: vec3f, sun: vec3f, sunLight: vec3f, skyLight: vec3f, shade: f32, more: vec3f, base: vec3f) -> vec3f {
  var n = normalize(n0);
  let q = p / 3.1;
  let w = abs(n) / (abs(n.x) + abs(n.y) + abs(n.z));
  let a = textureSample(map, grain, q.zy, 0);
  let b = textureSample(map, grain, q.xz, 0);
  let c = textureSample(map, grain, q.xy, 0);
  let t = a * w.x + b * w.y + c * w.z;
  let bump = vec3f(0.0, a.y * 2.0 - 1.0, a.x * 2.0 - 1.0) * w.x + vec3f(b.x * 2.0 - 1.0, 0.0, b.y * 2.0 - 1.0) * w.y + vec3f(c.xy * 2.0 - 1.0, 0.0) * w.z;
  n = normalize(n - 0.75 * bump);
  var tone = mix(vec3f(0.11, 0.062, 0.042), vec3f(0.2, 0.115, 0.075), more.y) * (0.6 + 0.8 * t.w);
  tone = mix(tone, base, 0.5 * smoothstep(0.55, 1.0, n.y));
  let low = smoothstep(-0.3, 0.45, more.z);
  let open = 0.5 + 0.5 * n.y;
  let bounce = sunLight * vec3f(0.36, 0.2, 0.115) * (1.0 - open) * 0.3;
  return tone * (sunLight * max(dot(n, sun), 0.0) * shade + (skyLight * open + bounce) * (0.35 + 0.65 * low)) * (0.55 + 0.6 * t.z);
}`);

/** Two shapes on the same points, made by cutting a ball with planes. The shader mixes them into as many as it likes. */
function shape(detail: number): BufferGeometry {
  const ball = new IcosahedronGeometry(1, detail);
  ball.deleteAttribute('normal');
  ball.deleteAttribute('uv');
  const geometry = mergeVertices(ball);
  const points = geometry.getAttribute('position');
  const cut = (name: string): Float32Array => {
    const rng = makeRng(derive(0, name));
    const planes = Array.from({ length: 13 }, () => ({
      n: new Vector3(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize(),
      d: rng.range(0.42, 0.78),
    }));
    const out = new Float32Array(points.count * 3);
    const p = new Vector3();
    for (let i = 0; i < points.count; i++) {
      p.fromBufferAttribute(points, i).normalize();
      let r = 1;
      for (const { n, d } of planes) {
        const c = p.dot(n);
        if (c > 0) r = Math.min(r, d / c);
      }
      p.multiplyScalar(r).toArray(out, 3 * i);
    }
    return out;
  };
  const [one, two] = [cut('stone-a'), cut('stone-b')];
  const normals = (at: Float32Array) => {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(at, 3));
    g.setIndex(geometry.index);
    g.computeVertexNormals();
    return g.getAttribute('normal');
  };
  const out = new BufferGeometry();
  out.setIndex(geometry.index);
  out.setAttribute('position', new Float32BufferAttribute(one, 3));
  out.setAttribute('normal', normals(one));
  out.setAttribute('position2', new Float32BufferAttribute(two, 3));
  out.setAttribute('normal2', normals(two));
  return out;
}

/** Loose stones. Each finds its place in the shader, on a triangle of the ground's own buffer. */
export class Rocks {
  readonly object = new Group();
  /** Indices, stones, and three zeros for each of the draws, as the graphics card fills them in. */
  readonly orders: IndirectStorageBufferAttribute;
  private readonly see = uniform(new Matrix4());
  private readonly clear: Any;
  private readonly kinds: {
    pass: Any;
    count: Any;
    list: StorageBufferAttribute;
    data: Float32Array;
    seeds: Uint32Array;
  }[];

  constructor(
    private readonly pieces: Pieces,
    draw: GroundDraw,
    sunShadow: Any,
  ) {
    const shapes = KINDS.flatMap(({ detail }) => [
      shape(detail),
      shape(Math.min(detail, TUNING.plain)),
    ]);
    this.orders = new IndirectStorageBufferAttribute(
      new Uint32Array(shapes.flatMap((g) => [g.index!.count, 0, 0, 0, 0])),
      1,
    );
    const counts = storage(this.orders, 'uint', shapes.length * 5).toAtomic();
    this.clear = Fn(() => {
      atomicStore(counts.element(instanceIndex.mul(5).add(1)), uint(0));
    })().compute(shapes.length, [shapes.length]);
    this.kinds = KINDS.map((kind, i) => {
      const { each, size, far } = kind;
      const most = TUNING.pieces * each;
      const data = new Float32Array(TUNING.pieces * 8);
      const list = new StorageBufferAttribute(data, 4);
      const pieceList = storage(list, 'vec4', data.length / 4).toReadOnly();
      const count = uniform(0, 'uint');
      // A stone that is drawn: its place from the eye and its size, and which of all it is.
      const places = storage(
        new StorageBufferAttribute(new Float32Array(8 * most), 4),
        'vec4',
        2 * most,
      );
      const names = storage(
        new StorageBufferAttribute(new Uint32Array(2 * most), 1),
        'uint',
        2 * most,
      );
      const pass = Fn(() => {
        If(instanceIndex.lessThan(count), () => {
          const spot = this.spot(i, instanceIndex, pieceList, draw);
          const wide = stoneSize({
            ...{ at: spot.at, lot: spot.lot, small: size[0], big: size[1], far, p: spot.p },
          }).toVar();
          const which = stoneKind({
            ...{ at: spot.at, size: wide, see: this.see, pixel: shared.pixel },
            ...{ fine: TUNING.fine, least: TUNING.least },
          }).toVar();
          If(which.lessThan(uint(2)), () => {
            const order = which.add(2 * i).mul(5);
            const n = atomicAdd(counts.element(order.add(1)), uint(1)).toVar();
            const to = which.mul(most).add(n).toVar();
            places.element(to).assign(vec4(spot.at, wide));
            names.element(to).assign(instanceIndex);
          });
        });
      })().compute(most);
      for (const plain of [0, 1]) {
        const geometry = shapes[2 * i + plain]!;
        geometry.setIndirect(this.orders, (2 * i + plain) * 20);
        const lists = { pieceList, places, names, first: plain * most };
        const mesh = new Mesh(geometry, this.skin(i, lists, draw, sunShadow));
        mesh.frustumCulled = false;
        mesh.castShadow = true;
        this.object.add(mesh);
      }
      return { pass, count, list, data, seeds: new Uint32Array(data.buffer) };
    });
  }

  /** What one of all stones is drawn from. */
  private lot(i: number, which: Any, pieceList: Any) {
    const { each } = KINDS[i]!;
    const piece = which.div(uint(each)).mul(2).toVar();
    const a = pieceList.element(piece).toVar();
    const b = pieceList.element(piece.add(1)).toVar();
    const lot = pick({ seed: floatBitsToUint(b.w), k: which.mod(uint(each)) }).toVar();
    return { a, b, lot };
  }

  /** Where one of all stones lies: from the eye, and on the ground's own pattern. */
  private spot(i: number, which: Any, pieceList: Any, draw: GroundDraw) {
    const { a, b, lot } = this.lot(i, which, pieceList);
    // A point of the piece, and the way to the next one along both sides.
    const x = lot.x.shiftRight(9).mod(uint(TILE.steps));
    const y = lot.y.shiftRight(9).mod(uint(TILE.steps));
    const n = floatBitsToUint(a.w)
      .mul(POINTS)
      .add(y.mul(TILE.steps + 1))
      .add(x)
      .toVar();
    const at = (m: Any) => {
      const k = m.mul(PIECES.stride).toVar();
      const get = (j: number) => draw.pointsNode.element(k.add(uint(j)));
      return f32Of(get(0), get(1), get(2));
    };
    const first = at(n).toVar();
    const across = lot.z.bitAnd(uint(1023)).toFloat().div(1023);
    const local = shared.turn.mul(mix(first, at(n.add(uint(TILE.steps + 2))), across)).toVar();
    return { at: a.xyz.add(local).toVar(), p: b.xyz.add(local).toVar(), lot };
  }

  private skin(
    i: number,
    from: { pieceList: Any; places: Any; names: Any; first: number },
    draw: GroundDraw,
    sunShadow: Any,
  ): NodeMaterial {
    const material = new NodeMaterial();
    material.name = `stones-${i}`;
    const v = {
      normal: varyingProperty('vec3', 'rNormal'),
      more: varyingProperty('vec3', 'rMore'),
      p: varyingProperty('vec3', 'rP'),
      at: varyingProperty('vec3', 'rAt'),
      air: varyingProperty('vec3', 'rAir'),
      left: varyingProperty('vec3', 'rLeft'),
    };
    const map = texture(draw.stuff);
    material.positionNode = Fn(() => {
      const own = instanceIndex.add(uint(from.first)).toVar();
      const place = from.places.toReadOnly().element(own).toVar();
      const { a, b, lot } = this.lot(i, from.names.toReadOnly().element(own), from.pieceList);
      const made = stone({
        ...{ at: place.xyz, up: vec3(0, 1, 0), size: place.w, lot },
        ...{ rest: attribute('position', 'vec3'), rest2: attribute('position2', 'vec3') },
        ...{ normal: attribute('normal', 'vec3'), normal2: attribute('normal2', 'vec3') },
      }).toVar();
      const here = made.element(0).toVar();
      const far = here.length();
      const air = airOf(shared.airEye, shared.sun, here.div(far), far.mul(0.001), 3).toVar();
      v.normal.assign(made.element(1));
      v.more.assign(made.element(2));
      v.p.assign(b.xyz.add(here.sub(a.xyz)));
      v.at.assign(here);
      v.air.assign(air.element(0).mul(shared.light));
      v.left.assign(air.element(1));
      return here;
    })();
    material.fragmentNode = Fn(() => {
      const far = v.at.length().toVar();
      const shade = mix(sunShadow.x, 1, smooth(150, 210, far));
      const color = stoneSkin({
        ...{
          map,
          grain: sampler(map),
          n0: v.normal,
          p: v.p,
          eye0: v.at.negate(),
          sun: shared.sun,
          shade,
        },
        ...{
          sunLight: shared.sunHere,
          skyLight: shared.skyHere,
          more: v.more,
          base: vec3(0.34, 0.175, 0.085),
        },
      });
      return vec4(vec3(color).mul(v.left).add(v.air), far);
    })();
    return material;
  }

  update(
    eye: Readonly<Vec>,
    camera: PerspectiveCamera,
    isInSight: (at: Readonly<Vec>, reach: number) => boolean,
  ): void {
    KINDS.forEach(({ cell, each, far }, i) => {
      const { count, list, data, seeds } = this.kinds[i]!;
      let n = 0;
      for (const piece of this.pieces.all.values()) {
        if (n >= TUNING.pieces) break;
        if (piece.cell > cell * 1.4 || piece.cell < cell * 0.7) continue;
        const [x, y, z] = [0, 1, 2].map((k) => piece.at[k]! - eye[k]!) as Vec;
        if (Math.hypot(x, y, z) - piece.reach > far || !isInSight([x, y, z], piece.reach + 12))
          continue;
        const m = 8 * n++;
        const { period } = PIECES;
        data.set(
          [x, y, z, 0, piece.at[0] % period, piece.at[1] % period, piece.at[2] % period, 0],
          m,
        );
        seeds[m + 3] = piece.slot;
        seeds[m + 7] = Math.imul(piece.id.x, 73_856_093) ^ Math.imul(piece.id.y, 19_349_663);
      }
      count.value = n * each;
      list.needsUpdate = true;
    });
    this.see.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  }

  /** Places for stones of each kind near the eye. */
  get places(): number[] {
    return this.kinds.map(({ count }) => count.value);
  }

  /** The graphics card finds the stones that are to be seen. Most places of a piece hold none. */
  compute(renderer: WebGPURenderer): void {
    this.object.visible = this.kinds.some(({ count }) => count.value > 0);
    if (!this.object.visible) return;
    renderer.compute(this.clear);
    for (const { pass } of this.kinds) renderer.compute(pass);
  }
}
