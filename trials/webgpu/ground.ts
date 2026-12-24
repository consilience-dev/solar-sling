import {
  BufferAttribute,
  BufferGeometry,
  ClampToEdgeWrapping,
  DataArrayTexture,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NodeMaterial,
  RepeatWrapping,
  RGFormat,
  StorageBufferAttribute,
  type Texture,
} from 'three/webgpu';
import { TILE, tileTriangles } from '@/sim/ground';
import { airChunk, shared } from './common';
import { PIECES, type Pieces, POINTS } from './pieces';
import { STUFF } from './stuff';
import {
  type Any,
  Fn,
  floatBitsToUint,
  instanceIndex,
  int,
  mix,
  sampler,
  storage,
  texture,
  uint,
  varyingProperty,
  vec3,
  vec4,
  vertexIndex,
  wgsl,
  wgslFn,
} from './tsl';
import groundText from './wgsl/ground.wgsl?raw';

const TUNING = {
  /** Steps that each point of the ground takes through the air. */
  airSteps: 7,
  /** The fewest steps, and after how many m there is one more. */
  airLeast: 2,
  airWide: 6000,
  sharp: 8,
  /** Squares across a strip. */
  strip: 6,
  /** Shadows of near things fade out over this part of the way from the middle of their ball to its skin. */
  shade: [0.72, 0.97] as const,
};

const at = groundText.indexOf('// `tone` is the colour of the piece');
const groundChunk = groundText.slice(0, at);
const groundMain = groundText.slice(groundText.indexOf('fn groundLight'));

export const signedOf = wgslFn('fn signedOf(v: u32) -> vec4f { return unpack4x8snorm(v); }');
export const shareOf = wgslFn('fn shareOf(v: u32) -> vec4f { return unpack4x8unorm(v); }');
export const f32Of = wgslFn(
  'fn f32Of(x: u32, y: u32, z: u32) -> vec3f { return bitcast<vec3f>(vec3u(x, y, z)); }',
);
export const airOf = wgslFn(
  `fn airOf(eye: vec3f, sun: vec3f, dir: vec3f, far: f32, steps: i32) -> mat3x3f {
    let way = airReach(eye, dir);
    return airAlong(eye, sun, dir, way.x, min(way.y, far), steps);
  }`,
  [airChunk],
);
export const sunAt = wgslFn(
  `fn sunAt(p: vec3f, sun: vec3f) -> vec3f {
    let r = length(p);
    return airSunAt(p, sun) * smoothstep(-0.006, 0.006, dot(p, sun) / r);
  }`,
  [airChunk],
);
export const skyAt = wgslFn('fn skyAt(rise: f32) -> vec3f { return airSky(rise); }', [airChunk]);
export const smooth = wgslFn(
  'fn smoothAt(a: f32, b: f32, x: f32) -> f32 { return smoothstep(a, b, x); }',
);
const heightOf = wgslFn(`fn heightOf(own: vec3f, middle: vec3f, high: f32) -> f32 {
  // Of the ground over the planet's radius, by a difference that stays exact.
  return high + dot(own, own + middle * 2000.0) / (length(middle * 1000.0 + own) + length(middle) * 1000.0);
}`);

const seenAt = wgslFn(`fn seenAt(map: texture_2d<f32>, grain: sampler, up: vec3f) -> vec3f {
  let at = vec2f(0.5 + atan2(up.x, up.z) / 6.28318531, 0.5 - asin(clamp(up.y, -1.0, 1.0)) / 3.14159265);
  let seen = textureSampleLevel(map, grain, at, 0.0).rgb / vec3f(0.36, 0.2, 0.115);
  return mix(vec3f(1.0), seen, 0.8);
}`);

/** The picture of the materials. */
export function stuffTexture(): DataArrayTexture {
  const { size, layers } = STUFF;
  const map = new DataArrayTexture(
    new Uint8Array(size * size * 4 * layers).fill(128),
    ...([size, size, layers] as const),
  );
  map.wrapS = map.wrapT = RepeatWrapping;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = TUNING.sharp;
  map.needsUpdate = true;
  return map;
}

/**
 * The same triangles in another order: down the piece in narrow strips. A card remembers only the last points it worked
 * out, and in rows as long as the piece it would forget each before the next row needs it.
 */
export function inStrips(list: Uint16Array): Uint16Array<ArrayBuffer> {
  const side = TILE.steps + 1;
  const keys: [number, number][] = [];
  for (let i = 0; i < list.length; i += 3) {
    const least = Math.min(list[i]!, list[i + 1]!, list[i + 2]!);
    const most = Math.max(list[i]!, list[i + 1]!, list[i + 2]!);
    // The skirts have points of their own, after all others, and stay as they are.
    const strip = Math.floor((least % side) / TUNING.strip);
    keys.push([most >= side * side ? 1e9 + i : strip * 1e6 + least, i]);
  }
  keys.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out = new Uint16Array(list.length);
  keys.forEach(([, from], n) => {
    out.set(list.subarray(from, from + 3), 3 * n);
  });
  return out;
}

/** The shadow at a place from the eye. It fades in from nothing, so that none is seen to begin. */
export const shadeAt = (sunShadow: Any, here: Any): Any => {
  const [from, to] = TUNING.shade;
  const out = here.sub(shared.shade.xyz).length().div(shared.shade.w);
  return mix(sunShadow.x, 1, smooth(from, to, out));
};

/** A picture for slopes, empty until they are worked out: 4608 x 2304 for the planet, 6400 x 2112 for the canyons. */
export function reliefTexture(columns: number, rows: number, isRound: boolean): DataTexture {
  const map = new DataTexture(
    new Uint8Array(2 * columns * rows).fill(128),
    ...([columns, rows, RGFormat] as const),
  );
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.wrapS = isRound ? RepeatWrapping : ClampToEdgeWrapping;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

/** The whole ground in one draw. */
export class GroundDraw {
  readonly mesh: Mesh<BufferGeometry, NodeMaterial>;
  readonly points: StorageBufferAttribute;
  readonly owns: StorageBufferAttribute;
  /** The buffers as shaders read them, for the stones that stand on the same points. */
  readonly pointsNode;
  readonly ownsNode;

  constructor(
    private readonly pieces: Pieces,
    readonly stuff: DataArrayTexture,
    sunShadow: Any,
    /** The colours of the whole planet, 5 km to the dot. */
    colors: Texture,
    /** The slopes of the measured heights: the whole planet, and the canyons. */
    reliefs: readonly [Texture, Texture],
  ) {
    this.points = new StorageBufferAttribute(pieces.points, 1);
    this.owns = new StorageBufferAttribute(pieces.owns, 4);
    const points = storage(this.points, 'uint', pieces.points.length).toReadOnly();
    const owns = storage(this.owns, 'vec4', pieces.owns.length / 4).toReadOnly();
    this.pointsNode = points;
    this.ownsNode = owns;

    const geometry = new BufferGeometry();
    geometry.setIndex(new BufferAttribute(inStrips(tileTriangles()), 1));
    // The points come out of the buffer. This is here only because a geometry has to have some.
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(3 * POINTS), 3));

    const material = new NodeMaterial();
    material.name = 'ground';
    // What goes from the points to the dots. Few numbers, for Apple's cards write all of them down for all points before
    // they draw the first dot, and start over when the room for that is full.
    const v = {
      normal: varyingProperty('vec4', 'gNormal'),
      here: varyingProperty('vec4', 'gHere'),
      tone: varyingProperty('vec4', 'gTone'),
      air: varyingProperty('vec4', 'gAir'),
      left: varyingProperty('vec3', 'gLeft'),
    };
    const whole = texture(colors);
    material.positionNode = Fn(() => {
      const own = instanceIndex.mul(PIECES.own / 4).toVar();
      const a = owns.element(own).toVar();
      const b = owns.element(own.add(1)).toVar();
      const c = owns.element(own.add(2));
      const middle = owns.element(own.add(3)).xyz.toVar();
      const slot = floatBitsToUint(a.w);
      const n = slot.mul(POINTS).add(vertexIndex).mul(PIECES.stride).toVar();
      const get = (k: number) => points.element(n.add(uint(k)));
      const place = f32Of(get(0), get(1), get(2)).toVar();
      const toParent = f32Of(get(3), get(4), get(5));
      const far0 = a.xyz.add(shared.turn.mul(place)).length();
      const glide = b.z.max(smooth(b.x, b.y, far0)).toVar();
      const now = place.add(toParent.mul(glide)).toVar();
      const local = shared.turn.mul(now).toVar();
      const here = a.xyz.add(local).toVar();
      const far = here.length().toVar();
      const toEye = here.div(far).negate().toVar();
      const n0 = signedOf(get(6)).toVar();
      const tone = mix(shareOf(get(8)), shareOf(get(9)), glide).toVar();
      v.normal.assign(vec4(shared.turn.mul(mix(n0.xyz, signedOf(get(7)).xyz, glide)), n0.w.max(0)));
      const from = shared.turn.mul(middle.add(now.mul(0.001))).toVar();
      const up = from.normalize().toVar();
      // Its middle colour, or the made ground would turn darker for being multiplied by it.
      const seen = seenAt({
        map: whole,
        grain: sampler(whole),
        up: shared.turn.transpose().mul(up),
      });
      v.tone.assign(vec4(tone.rgb.mul(tone.rgb).mul(seen), tone.a));
      const air = airOf(
        shared.airEye,
        shared.sun,
        toEye.negate(),
        far.mul(0.001),
        // Near by the air hardly changes on the way.
        int(
          far
            .mul(1 / TUNING.airWide)
            .add(TUNING.airLeast)
            .min(TUNING.airSteps),
        ),
      ).toVar();
      v.air.assign(vec4(air.element(0).mul(shared.light), heightOf(now, middle, c.w)));
      v.left.assign(air.element(1));
      v.here.assign(vec4(here, b.w.mul(glide.add(1))));
      return here;
    })();

    const map = texture(stuff);
    const [slopes, canyons] = reliefs.map((r) => texture(r));
    const lightOf = wgslFn(groundMain, [wgsl(groundChunk)]);
    material.fragmentNode = Fn(() => {
      const here = v.here.xyz;
      const far = here.length().toVar();
      const from1 = shared.airEye.add(here.mul(0.001)).toVar();
      const up = from1.normalize().toVar();
      const shade = shadeAt(sunShadow, here).toVar();
      const color = lightOf({
        ...{
          map,
          grain: sampler(map),
          normal: v.normal.xyz,
          up0: up,
          eye0: here.negate(),
          sun: shared.sun,
        },
        ...{ p: here.add(shared.eyeOn), base: v.tone, far, pixel: shared.pixel },
        sunLight: sunAt(from1, shared.sun).mul(shared.light),
        skyLight: skyAt(up.dot(shared.sun)).add(0.0025).mul(shared.light),
        info: vec4(v.here.w, v.air.w, v.normal.w, shade),
        ...{ whole: slopes, canyons, round0: sampler(slopes), turn: shared.turn },
      });
      return vec4(vec3(color).mul(v.left).add(v.air.xyz), far);
    })();
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'ground';
  }

  /** A piece has come into this slot. */
  added(slot: number): void {
    const count = POINTS * PIECES.stride;
    this.points.addUpdateRange(slot * count, count);
    this.points.needsUpdate = true;
  }

  update(): void {
    const { length } = this.pieces.show;
    this.mesh.count = Math.max(1, length);
    this.mesh.visible = length > 0;
    this.owns.clearUpdateRanges();
    this.owns.addUpdateRange(0, length * PIECES.own);
    this.owns.needsUpdate = true;
  }
}
