import {
  BufferAttribute,
  BufferGeometry,
  DataArrayTexture,
  type DirectionalLight,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NodeMaterial,
  RepeatWrapping,
  StorageBufferAttribute,
  type Texture,
} from 'three/webgpu';
import { tileTriangles } from '@/sim/ground';
import { airChunk, shared } from './common';
import { PIECES, type Pieces, POINTS } from './pieces';
import { STUFF } from './stuff';
import {
  type Any,
  Fn,
  floatBitsToUint,
  instanceIndex,
  mix,
  sampler,
  shadow,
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
  sharp: 8,
  /** Shadows of near things end so far from the eye, m. */
  shade: [150, 210] as const,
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
    sun: DirectionalLight,
    /** The colours of the whole planet, 5 km to the dot. */
    colors: Texture,
  ) {
    this.points = new StorageBufferAttribute(pieces.points, 1);
    this.owns = new StorageBufferAttribute(pieces.owns, 4);
    const points = storage(this.points, 'uint', pieces.points.length).toReadOnly();
    const owns = storage(this.owns, 'vec4', pieces.owns.length / 4).toReadOnly();
    this.pointsNode = points;
    this.ownsNode = owns;

    const geometry = new BufferGeometry();
    geometry.setIndex(new BufferAttribute(tileTriangles(), 1));
    // The points come out of the buffer. This is here only because a geometry has to have some.
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(3 * POINTS), 3));

    const material = new NodeMaterial();
    material.name = 'ground';
    const v = {
      normal: varyingProperty('vec3', 'gNormal'),
      up: varyingProperty('vec3', 'gUp'),
      eye: varyingProperty('vec3', 'gEye'),
      p: varyingProperty('vec3', 'gP'),
      tone: varyingProperty('vec4', 'gTone'),
      sun: varyingProperty('vec3', 'gSun'),
      sky: varyingProperty('vec3', 'gSky'),
      air: varyingProperty('vec3', 'gAir'),
      left: varyingProperty('vec3', 'gLeft'),
      info: varyingProperty('vec4', 'gInfo'),
    };
    const whole = texture(colors);
    material.positionNode = Fn(() => {
      const own = instanceIndex.mul(PIECES.own / 4).toVar();
      const a = owns.element(own).toVar();
      const b = owns.element(own.add(1)).toVar();
      const c = owns.element(own.add(2)).toVar();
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
      v.normal.assign(shared.turn.mul(mix(n0.xyz, signedOf(get(7)).xyz, glide)));
      v.p.assign(c.xyz.add(local));
      v.eye.assign(toEye);
      const from = shared.turn.mul(middle.add(now.mul(0.001))).toVar();
      const up = from.normalize().toVar();
      v.up.assign(up);
      // Its middle colour, or the made ground would turn darker for being multiplied by it.
      const seen = seenAt({
        map: whole,
        grain: sampler(whole),
        up: shared.turn.transpose().mul(up),
      });
      v.tone.assign(vec4(tone.rgb.mul(tone.rgb).mul(seen), tone.a));
      v.sun.assign(sunAt(from, shared.sun).mul(shared.light));
      v.sky.assign(skyAt(up.dot(shared.sun)).add(0.0025).mul(shared.light));
      const air = airOf(
        shared.airEye,
        shared.sun,
        toEye.negate(),
        far.mul(0.001),
        TUNING.airSteps,
      ).toVar();
      v.air.assign(air.element(0).mul(shared.light));
      v.left.assign(air.element(1));
      v.info.assign(vec4(b.w.mul(glide.add(1)), heightOf(now, middle, c.w), n0.w.max(0), far));
      return here;
    })();

    const map = texture(stuff);
    const lightOf = wgslFn(groundMain, [wgsl(groundChunk)]);
    material.fragmentNode = Fn(() => {
      const far = v.info.w;
      const [from, to] = TUNING.shade;
      const shade = mix(shadow(sun).x, 1, smooth(from, to, far)).toVar();
      const color = lightOf({
        ...{ map, grain: sampler(map), normal: v.normal, up0: v.up, eye0: v.eye, sun: shared.sun },
        ...{ p: v.p, base: v.tone, sunLight: v.sun, skyLight: v.sky, far, pixel: shared.pixel },
        info: vec4(v.info.xyz, shade),
      });
      const see = new URLSearchParams(location.search).get('see');
      if (see) {
        const views: Record<string, Any> = {
          normal: v.normal.mul(0.5).add(0.5),
          tone: v.tone.rgb.mul(2),
          sun: v.sun.mul(0.3),
          sky: v.sky,
          left: v.left,
          air: v.air,
          seen: vec3(v.info.z),
          shade: vec3(shade),
          cell: vec3(v.info.x.div(10)),
          amb: vec3(v.tone.a),
          up: v.up.mul(0.5).add(0.5),
        };
        return vec4(views[see], far);
      }
      return vec4(vec3(color).mul(v.left).add(v.air), far);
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
