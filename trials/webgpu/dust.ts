import {
  ClampToEdgeWrapping,
  Data3DTexture,
  type DataTexture,
  HalfFloatType,
  LinearFilter,
  NodeMaterial,
  QuadMesh,
  RedFormat,
  RenderTarget,
  RepeatWrapping,
  RGBAFormat,
  Storage3DTexture,
  Vector3,
  Vector4,
  type WebGPURenderer,
} from 'three/webgpu';
import { shared } from './common';
import { cutter } from './cut';
import type { Flight } from './flight';
import { PLACE, type Vec } from './place';
import { DUST_NOISE } from './stuff';
import {
  type Any,
  Fn,
  globalId,
  ivec3,
  sampler,
  screenCoordinate,
  texture,
  texture3D,
  textureStore,
  uniform,
  uv,
  vec3,
  vec4,
  wgslFn,
} from './tsl';
import dustText from './wgsl/dust.wgsl?raw';

const TUNING = {
  /** Cells across, up and along, and how wide a cell is, m. */
  cells: [72, 36, 120] as const,
  cell: 1.15,
  /** The middle of the box lies so far behind the ship and over it, m. */
  behind: 42,
  over: 4,
  /** Rounds that even out the pressure. An even number. */
  rounds: 10,
  /** The dust is seen in a picture of half the size, and never one of more dots across than this: it has no fine edges. */
  share: 0.5,
  widest: 960,
  /** No dust is worked out above this, m over the ground, or farther than this from the place. */
  top: 420,
  reach: 2400,
};

const { part, call } = cutter(dustText);
const noiseFn = part('dustNoise');
const still = part('dustStill', [noiseFn]);
const toBox = part('dustToBox');
const fromBox = part('dustFromBox');
const hull = part('dustHull');
const cell = part('dustCell');
const move = call('dustMove', [still, toBox, fromBox, hull]);
const press = call('dustPress', [cell]);
const even = call('dustEven', [cell]);
const right = call('dustRight', [cell]);
const see = call('dustSee', [part('dustAt', [still, toBox, noiseFn])]);
const hullAt = wgslFn(
  `fn hullAt(c: vec3f, middle: vec3f, right: vec3f, size: vec3f, ship: vec3f, sr: vec3f, su: vec3f, sb: vec3f) -> f32 {
    return dustHull(dustFromBox(c, middle, right, size), ship, sr, su, sb);
  }`,
  [hull, fromBox],
);
/** The dust picture is half as large. Where an edge runs through, only those of its dots count that lie as far away. */
const lay = wgslFn(`fn lay(scene: texture_2d<f32>, dust: texture_2d<f32>, uv: vec2f) -> vec3f {
  let full = vec2f(textureDimensions(scene));
  let half = vec2f(textureDimensions(dust));
  let own = textureLoad(scene, vec2i(uv * full), 0);
  let at = uv * half - 0.5;
  let i = floor(at);
  let f = at - i;
  var sum = vec4f(0.0);
  var all = 0.0;
  // Four by four: as wide as the pattern by which the steps of neighbouring dots are shifted.
  for (var k = 0; k < 16; k++) {
    let o = vec2f(f32(k & 3), f32(k >> 2)) - 1.0;
    let q = clamp(i + o, vec2f(0.0), half - 1.0);
    let far = textureLoad(scene, vec2i((q + 0.5) / half * full), 0).a;
    let w = max(1.0 - abs(o - f) / vec2f(2.0), vec2f(0.0));
    let near = (w.x * w.y + 0.003) / (0.02 + abs(min(far, 2000.0) - min(own.a, 2000.0)) / min(own.a, 2000.0));
    sum += textureLoad(dust, vec2i(q), 0) * near;
    all += near;
  }
  sum /= all;
  return own.rgb * sum.a + sum.rgb;
}`);

/** The air round the ship as a box of cells, and the dust in it. */
export class Dust {
  readonly noise: Data3DTexture;
  readonly target = new RenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false });
  isOn = false;
  private readonly passes: Any[] = [];
  private readonly quad: QuadMesh;
  private readonly u = {
    ...{ middle: uniform(new Vector3()), right: uniform(new Vector3(1, 0, 0)) },
    ...{ middle0: uniform(new Vector3()), right0: uniform(new Vector3(1, 0, 0)) },
    ...{ ship: uniform(new Vector3()), speed: uniform(new Vector3()) },
    ...{ sr: uniform(new Vector3()), su: uniform(new Vector3()), sb: uniform(new Vector3()) },
    ...{ ground: uniform(new Vector4()), thrust: uniform(0), dt: uniform(0) },
  };

  constructor(scene: RenderTarget, land: DataTexture, half: Any, axes: Any) {
    const n = DUST_NOISE;
    this.noise = new Data3DTexture(new Uint8Array(n * n * n), n, n, n);
    this.noise.format = RedFormat;
    this.noise.minFilter = this.noise.magFilter = LinearFilter;
    this.noise.wrapS = this.noise.wrapT = this.noise.wrapR = RepeatWrapping;
    this.noise.needsUpdate = true;
    const [nx, ny, nz] = TUNING.cells;
    const box = () => {
      const t = new Storage3DTexture(nx, ny, nz);
      t.format = RGBAFormat;
      t.type = HalfFloatType;
      t.generateMipmaps = false;
      t.wrapS = t.wrapT = t.wrapR = ClampToEdgeWrapping;
      return t;
    };
    const [air, next, flat, flat2] = [box(), box(), box(), box()];
    const { u } = this;
    const size = vec3(nx * TUNING.cell, ny * TUNING.cell, nz * TUNING.cell);
    const top = ivec3(nx - 1, ny - 1, nz - 1);
    const at = ivec3(globalId);
    const c = vec3(globalId)
      .add(0.5)
      .div(vec3(nx, ny, nz));
    const run = (to: Storage3DTexture, make: () => Any) =>
      this.passes.push(
        Fn(() => {
          textureStore(to, globalId, make()).toWriteOnly();
        })().compute([nx / 4, ny / 4, nz / 4], [4, 4, 4]),
      );
    const noise = texture3D(this.noise);
    const ship = { shipRight: u.sr, shipUp: u.su, shipBack: u.sb, ship: u.ship };
    run(next, () => {
      const field = texture3D(air);
      return move({
        ...{ field, s: sampler(field), noise, ns: sampler(noise), cell: c, size, ...ship },
        ...{ middle: u.middle, right: u.right, middle0: u.middle0, right0: u.right0 },
        ...{ shipSpeed: u.speed, ground: u.ground, thrust: u.thrust, t: shared.time, dt: u.dt },
      });
    });
    run(flat, () => press({ field: texture3D(next), at, top, cell: c }));
    for (let i = 0; i < TUNING.rounds; i++)
      run(i & 1 ? flat : flat2, () => even({ press: texture3D(i & 1 ? flat2 : flat), at, top }));
    run(air, () =>
      right({
        ...{ field: texture3D(next), press: texture3D(flat), at, top },
        hull: hullAt({
          ...{ c, middle: u.middle, right: u.right, size, ship: u.ship },
          ...{ sr: u.sr, su: u.su, sb: u.sb },
        }),
      }),
    );

    const material = new NodeMaterial();
    material.name = 'dust';
    const slice = new URLSearchParams(location.search).get('slice');
    material.fragmentNode = Fn(() => {
      const field = texture3D(air);
      if (slice) {
        const f = field.sample(
          slice === 'top' ? vec3(uv().y, 0.4, uv().x) : vec3(0.5, uv().y.oneMinus(), uv().x),
        );
        return vec4(f.a.mul(12), f.xyz.length().div(70), f.y.div(20).abs(), 0);
      }
      const xy = uv().mul(2).sub(1);
      const ray = axes.mul(vec3(xy.x.mul(half.x), xy.y.negate().mul(half.y), -1));
      return see({
        ...{ scene: texture(scene.texture), field, s: sampler(field), noise, ns: sampler(noise) },
        ...{ land: texture(land), landStep: PLACE.patch.step, uv: uv(), dot0: screenCoordinate.xy },
        ...{
          ray,
          eye: shared.eye,
          sun: shared.sun,
          sunLight: shared.sunHere,
          skyLight: shared.skyHere,
        },
        ...{ middle: u.middle, right: u.right, size, ...ship, t: shared.time },
      });
    })();
    this.quad = new QuadMesh(material);
  }

  /** The picture with the dust before it. */
  over(scene: Any): Any {
    return vec4(lay({ scene, dust: texture(this.target.texture), uv: uv() }), 1);
  }

  resize(width: number, height: number): void {
    const share = Math.min(TUNING.share, TUNING.widest / width);
    this.target.setSize(Math.ceil(width * share), Math.ceil(height * share));
  }

  /** `ground` is the y of the ground below the ship, and its slope to the east and to the south. */
  update(
    renderer: WebGPURenderer,
    flight: Flight,
    ground: readonly [number, number, number],
    dt: number,
    isOff = false,
  ): void {
    const { at, speed, right: sr, up, back, high, eye } = flight;
    const was = this.isOn;
    this.isOn = !isOff && high < TUNING.top && Math.hypot(eye[0], eye[2]) < TUNING.reach;
    if (!this.isOn) return;
    const { u } = this;
    u.middle0.value.copy(u.middle.value);
    u.right0.value.copy(u.right.value);
    const flat = Math.hypot(sr[0], sr[2]) || 1;
    const side: Vec = [sr[0] / flat, 0, sr[2] / flat];
    u.right.value.set(...side);
    u.middle.value.set(
      at[0] - side[2] * TUNING.behind,
      at[1] + TUNING.over,
      at[2] + side[0] * TUNING.behind,
    );
    if (!was) {
      u.middle0.value.set(1e6, 0, 0);
      u.right0.value.copy(u.right.value);
    }
    u.ship.value.set(...at);
    const slow = Math.min(1, 110 / Math.max(1, Math.hypot(...speed)));
    u.speed.value.set(...(speed.map((v) => v * slow) as Vec));
    u.sr.value.set(...sr);
    u.su.value.set(...up);
    u.sb.value.set(...back);
    u.ground.value.set(...ground, 0);
    u.thrust.value = flight.thrust;
    u.dt.value = Math.min(dt, 0.05);
    // One pass for all steps: each call of its own would be a pass of its own.
    renderer.compute(this.passes);
  }

  render(renderer: WebGPURenderer): void {
    renderer.setRenderTarget(this.target);
    if (this.isOn) this.quad.render(renderer);
    else {
      renderer.setClearColor(0x000000, 1);
      renderer.clear();
    }
  }
}
