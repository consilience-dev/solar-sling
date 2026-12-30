import {
  Color,
  CustomBlending,
  type Data3DTexture,
  DataTexture,
  FloatType,
  GLSL3,
  HalfFloatType,
  type IUniform,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix3,
  Mesh,
  NearestFilter,
  NoBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  OrthographicCamera,
  type PerspectiveCamera,
  PlaneGeometry,
  RedFormat,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  type Vector3Tuple,
  Vector4,
  WebGL3DRenderTarget,
  WebGLCubeRenderTarget,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { makeRng } from '@/core/prng';
import { planets } from '@/sim';
import type { RenderContext } from '../core/types';
import { makeWorldNoise } from '../worlds/noise';
import type { AirUniforms } from './air';
import joinFrag from './glsl/cloud-join.frag.glsl?raw';
import mapFrag from './glsl/cloud-map.frag.glsl?raw';
import mapVert from './glsl/cloud-map.vert.glsl?raw';
import noiseFrag from './glsl/cloud-noise.frag.glsl?raw';
import pastFrag from './glsl/cloud-past.frag.glsl?raw';
import smoothFrag from './glsl/cloud-smooth.frag.glsl?raw';
import cloudsFrag from './glsl/clouds.frag.glsl?raw';
import fineFrag from './glsl/clouds-fine.frag.glsl?raw';
import tallFrag from './glsl/clouds-tall.frag.glsl?raw';
import roughFrag from './glsl/rough.frag.glsl?raw';
import skyVert from './glsl/sky.vert.glsl?raw';
import thingsFrag from './glsl/things.frag.glsl?raw';
import type { CloudLook } from './made';
import type { Rings } from './rings';
import { METRES } from './scale';

/**
 * Clouds that a ship can fly into. Each planet has one map of its weather, drawn once, and everything finer is cut from
 * one block of noise. The same shader draws the ball in the distance and the inside of a cloud, so there is nothing to swap.
 */
const TUNING = {
  /** Points of a planet's weather map from west to east. */
  map: { bands: 4096, weather: 3072, box: 1536 },
  /** Sizes of the noise in the weather, on the flat map and on the box. */
  octaves: { flat: 7, box: 8 },
  /** How far the noise pulls the shapes of the weather apart, km, and the smallest step for each km from the eye. */
  ...{ astray: 24, finest: 0.018 },
  things: 128,
  noise: 128,
  steps: { half: 72, small: 40, fine: 56, tall: 60 },
  /** The lowest and the highest cloud where they have relief, km. The numbers of cloud-tall.glsl. */
  tall: [1.1, 14.5] as const,
  /** The half-size picture never has more lines than this: soft things need no more, and it saves half the work at 4K. */
  lines: 600,
  /** From this half angle on, rad, a planet fills so much of the picture that its clouds are worked out at half the size. */
  half: 0.2,
  /** From one picture to the next the eye moves less than this share of its way to the planet's middle, or it jumped. */
  jump: 0.05,
  /** Spots of a giant and storms of a world with a sea, and how wide they are, rad. */
  spots: { most: 12, bands: [0.02, 0.055] as const, great: 0.115, storms: [0.1, 0.24] as const },
  /** The noise repeats whole in this many of its widest tiles. */
  period: 64,
};

/** What the ground has to know to be in the same shadows. */
/** What the shaders of a finer world have to know about its clouds. */
export const cloudDefines = (
  look: { isFine?: boolean; isTall?: boolean },
  radius: number,
): Record<string, string> => ({
  ...(look.isFine && {
    ...{ FINE: '', ASTRAY: TUNING.astray.toFixed(1), NOISE: TUNING.noise.toFixed(1) },
  }),
  ...(look.isTall && { TALL: '', MAP_KM: mapKm(radius, 4 * TUNING.map.box) }),
});
const mapKm = (radius: number, points: number) =>
  ((2 * Math.PI * radius) / 1000 / points).toFixed(4);

const plane = new PlaneGeometry(2, 2);
const flat = new OrthographicCamera();

/** Draws one full picture into a target and leaves the renderer as it was. */
function draw(renderer: WebGLRenderer, scene: Scene, to: WebGLRenderTarget | null, slice = 0) {
  const before = renderer.getRenderTarget();
  const { autoClear } = renderer;
  const color = renderer.getClearColor(new Color());
  const alpha = renderer.getClearAlpha();
  renderer.autoClear = true;
  renderer.setClearColor(0, 0);
  renderer.setRenderTarget(to, slice);
  renderer.render(scene, flat);
  renderer.setRenderTarget(before);
  renderer.setClearColor(color, alpha);
  renderer.autoClear = autoClear;
}

/**
 * The clouds of a tall sky over many pictures. In each one only a quarter of the points is looked at, corner to corner, and
 * the others keep what they had, moved with the eye.
 */
class CloudPast {
  private readonly looks: WebGLRenderTarget;
  private readonly both: [WebGLRenderTarget, WebGLRenderTarget];
  private readonly scene = new Scene();
  private count = 0;
  private was: { at: Vector3Tuple; axes: Matrix3; half: Vector2 } | null = null;
  /** For the shader that looks. */
  readonly ask = {
    ...{ uTurn: { value: new Vector2() }, uRound: { value: 0 } },
    uSmooth: { value: new Vector2(8, 8) },
  };
  private readonly uniforms;

  constructor(private readonly ctx: RenderContext) {
    const make = () => {
      const target = new WebGLRenderTarget(8, 8, {
        count: 2,
        type: HalfFloatType,
        depthBuffer: false,
      });
      const away = target.textures[1]!;
      away.type = FloatType;
      away.minFilter = away.magFilter = NearestFilter;
      return target;
    };
    this.looks = make();
    this.both = [make(), make()];
    this.uniforms = {
      ...{
        uLooks: { value: this.looks.textures[0]! },
        uLooksAway: { value: this.looks.textures[1]! },
      },
      ...{
        uPast: { value: this.both[0].textures[0]! },
        uPastAway: { value: this.both[0].textures[1]! },
      },
      ...{ uTurn: this.ask.uTurn, uWent: { value: new Vector4() } },
      ...{ uEyeAxes: { value: new Matrix3() }, uPastAxes: { value: new Matrix3() } },
      ...{ uHalf: { value: new Vector2() }, uPastHalf: { value: new Vector2() } },
    };
    const material = new ShaderMaterial({
      ...{ name: 'cloud-past', glslVersion: GLSL3, vertexShader: mapVert, depthTest: false },
      ...{ fragmentShader: pastFrag, uniforms: this.uniforms },
    });
    this.scene.add(new Mesh(plane, material));
  }

  /** Draws `clouds` as seen from `at`, m from the planet's middle. */
  draw(
    clouds: Scene,
    at: Vector3Tuple,
    axes: Matrix3,
    half: Vector2,
    k: number,
  ): WebGLRenderTarget {
    const { ask, uniforms, both, looks } = this;
    const { x, y } = this.ctx.shared.uResolution.value;
    const [w, h] = [Math.max(8, Math.ceil(x * k)), Math.max(8, Math.ceil(y * k))];
    if (both[0].width !== w || both[0].height !== h) {
      for (const target of both) target.setSize(w, h);
      looks.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
      ask.uSmooth.value.set(w, h);
      this.was = null;
    }
    const turn = this.count & 3;
    ask.uTurn.value.set(turn === 1 || turn === 2 ? 1 : 0, turn === 1 || turn === 3 ? 1 : 0);
    ask.uRound.value = (this.count >> 2) & 255;
    draw(this.ctx.renderer, clouds, looks);
    const { was } = this;
    const [from, to] = this.count & 1 ? [both[0], both[1]] : [both[1], both[0]];
    this.count++;
    uniforms.uPast.value = from.textures[0]!;
    uniforms.uPastAway.value = from.textures[1]!;
    uniforms.uEyeAxes.value.copy(axes);
    uniforms.uHalf.value.copy(half);
    const went = was ? at.map((v, i) => v - was.at[i]!) : [0, 0, 0];
    // After a jump the past shows another place.
    const isNear = was !== null && Math.hypot(...went) < TUNING.jump * Math.hypot(...at);
    uniforms.uWent.value.set(
      went[0]! / METRES,
      went[1]! / METRES,
      went[2]! / METRES,
      isNear ? 1 : 0,
    );
    if (was) {
      uniforms.uPastAxes.value.copy(was.axes);
      uniforms.uPastHalf.value.copy(was.half);
    }
    draw(this.ctx.renderer, this.scene, to);
    this.was = { at: [...at], axes: axes.clone(), half: half.clone() };
    return to;
  }

  forget(): void {
    this.was = null;
  }

  dispose(): void {
    for (const target of [this.looks, ...this.both]) target.dispose();
  }
}

/** What all cloudy planets of a flight share: the noise, and the half-size picture. */
export class CloudKit {
  readonly noise: { value: WebGL3DRenderTarget['texture'] };
  /** Blocks of stones, of crowns, of soft and of broken ground, for the ground of a world that is drawn with more care. */
  readonly things: { value: WebGL3DRenderTarget['texture'] | null } = { value: null };
  readonly crowns: { value: WebGL3DRenderTarget['texture'] | null } = { value: null };
  readonly soft: { value: WebGL3DRenderTarget['texture'] | null } = { value: null };
  readonly crags: { value: WebGL3DRenderTarget['texture'] | null } = { value: null };
  private readonly blocks: WebGL3DRenderTarget[] = [];
  private readonly block: WebGL3DRenderTarget;
  readonly smooth: Data3DTexture = makeWorldNoise();
  /** The clouds as they come out, and smooth. */
  readonly past: CloudPast;
  readonly rough: WebGLRenderTarget;
  readonly target: WebGLRenderTarget;
  private readonly smoother = new Scene();
  private isMade = false;
  /** Points along a side that one smooth point is the mean of. */
  readonly blur = { value: 4 };

  constructor(readonly ctx: RenderContext) {
    const { noise } = TUNING;
    this.block = new WebGL3DRenderTarget(noise, noise, noise, { depthBuffer: false });
    const { texture } = this.block;
    texture.wrapS = texture.wrapT = texture.wrapR = RepeatWrapping;
    texture.minFilter = texture.magFilter = LinearFilter;
    this.noise = { value: texture };
    const half = { count: 2, type: HalfFloatType, depthBuffer: false } as const;
    this.past = new CloudPast(ctx);
    this.rough = new WebGLRenderTarget(8, 8, half);
    this.target = new WebGLRenderTarget(8, 8, half);
    // How far away the cloud is needs more digits than its colour, or it would sink into the ground in stripes.
    for (const target of [this.rough, this.target]) {
      const away = target.textures[1]!;
      away.type = FloatType;
      away.minFilter = away.magFilter = NearestFilter;
    }
    const [clouds, away] = this.rough.textures;
    const material = new ShaderMaterial({
      ...{ name: 'cloud-smooth', glslVersion: GLSL3, vertexShader: mapVert, depthTest: false },
      fragmentShader: smoothFrag,
      uniforms: { uClouds: { value: clouds }, uCloudsAway: { value: away }, uBlur: this.blur },
    });
    this.smoother.add(new Mesh(plane, material));
  }

  /** Half the picture's size, whatever that is now. Returns how many times wider its points are. */
  fit(): number {
    const { x, y } = this.ctx.shared.uResolution.value;
    const k = this.share();
    for (const target of [this.rough, this.target])
      target.setSize(Math.max(8, Math.ceil(x * k)), Math.max(8, Math.ceil(y * k)));
    return 1 / k;
  }
  /** The size of the soft clouds over that of the picture. */
  share(): number {
    return Math.min(0.5, TUNING.lines / this.ctx.shared.uResolution.value.y);
  }
  smoothen(): void {
    draw(this.ctx.renderer, this.smoother, this.target);
  }

  /** The block of noise is drawn when it is first needed, and again when the graphics card lost it. */
  make(): void {
    if (this.isMade) return;
    this.isMade = true;
    const scene = new Scene();
    const slice = { value: 0 };
    const material = new ShaderMaterial({
      ...{ name: 'cloud-noise', glslVersion: GLSL3, vertexShader: mapVert },
      ...{ fragmentShader: noiseFrag, uniforms: { uSlice: slice }, depthTest: false },
    });
    scene.add(new Mesh(plane, material));
    for (let i = 0; i < TUNING.noise; i++) {
      slice.value = (i + 0.5) / TUNING.noise;
      if (this.blocks.length > 0)
        this.block.texture.generateMipmaps = i === 0 || i === TUNING.noise - 1;
      draw(this.ctx.renderer, scene, this.block as unknown as WebGLRenderTarget, i);
    }
    material.dispose();
    this.fillThings();
  }

  /** Asks for the two blocks of things. They are drawn with the noise. */
  wantThings(): void {
    if (this.blocks.length > 0) return;
    this.block.texture.minFilter = LinearMipmapLinearFilter;
    this.block.texture.generateMipmaps = true;
    const { things } = TUNING;
    for (const slot of [this.things, this.crowns, this.soft, this.crags]) {
      const block = new WebGL3DRenderTarget(things, things, things, { depthBuffer: false });
      const { texture } = block;
      texture.wrapS = texture.wrapT = texture.wrapR = RepeatWrapping;
      texture.magFilter = LinearFilter;
      // From afar the smaller copies are read. Without them each look would fetch from another end of the memory.
      texture.minFilter = LinearMipmapLinearFilter;
      texture.generateMipmaps = true;
      this.blocks.push(block);
      slot.value = texture;
    }
  }

  private fillThings(): void {
    const scene = new Scene();
    const slice = { value: 0 };
    this.blocks.forEach((block, n) => {
      const material = new ShaderMaterial({
        ...{ name: 'things', glslVersion: GLSL3, vertexShader: mapVert, depthTest: false },
        fragmentShader: n < 2 ? thingsFrag : roughFrag,
        uniforms: { uSlice: slice },
        defines: n === 1 ? { CROWNS: '' } : n === 3 ? { CRAGS: '' } : {},
      });
      const mesh = new Mesh(plane, material);
      scene.add(mesh);
      for (let i = 0; i < TUNING.things; i++) {
        slice.value = (i + 0.5) / TUNING.things;
        // The smaller copies are made once, when the last slice is there.
        block.texture.generateMipmaps = i === 0 || i === TUNING.things - 1;
        draw(this.ctx.renderer, scene, block as unknown as WebGLRenderTarget, i);
      }
      mesh.removeFromParent();
      material.dispose();
    });
  }

  lost(): void {
    this.isMade = false;
    this.past.forget();
  }

  dispose(): void {
    this.block.dispose();
    for (const block of this.blocks) block.dispose();
    this.smooth.dispose();
    this.past.dispose();
    this.rough.dispose();
    this.target.dispose();
  }
}

export interface CloudSight {
  camera: PerspectiveCamera;
  /** The ship from the planet's middle, m, half the angle that the planet fills, and the angle of a pixel. */
  ship: readonly [number, number, number];
  half: number;
  pixel: number;
}

/** The clouds of one planet. */
export class Clouds {
  /** One is worked out in the picture itself, for a small ball, and the other lays the half-size picture over it. */
  readonly object: Mesh<PlaneGeometry, ShaderMaterial>;
  readonly join: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly scene = new Scene();
  private readonly near: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly map: WebGLRenderTarget | WebGLCubeRenderTarget;
  private lift: Float32Array | null = null;
  private isDrawn = false;
  private isHalf = false;
  private readonly at: Vector3Tuple = [0, 0, 0];
  private readonly uniforms;
  /** For the ground below: what its shader needs to know where a cloud stands before the star. */
  readonly shade: Record<
    'uWeather' | 'uCloudNoise' | 'uCloudAt' | 'uTile' | 'uCloudHigh',
    IUniform
  > & { uWeatherBox?: IUniform; uTallAxis?: IUniform };

  constructor(
    private readonly kit: CloudKit,
    name: string,
    private readonly look: CloudLook,
    private readonly air: AirUniforms,
    private readonly radius: number,
    starK: number,
    depth: { value: Vector4 },
    hasAir: boolean,
    rings: Rings['shade'] | null = null,
    /** Turns a direction so that the planet's axis points along y. */
    private readonly toAxis: Matrix3 = new Matrix3(),
  ) {
    const { ctx } = kit;
    const { clouds, zone, belt, spot, under, gas, shell, tile } = look;
    const vec = (v: readonly [number, number, number]) => ({ value: new Vector3(...v) });
    const wide = clouds.kind === 'bands' ? TUNING.map.bands : TUNING.map.weather;
    const { box } = TUNING.map;
    const smooth = {
      ...{ depthBuffer: false, generateMipmaps: true },
      ...{ minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter },
    } as const;
    if (look.isFine) kit.wantThings();
    this.map = look.isFine
      ? new WebGLCubeRenderTarget(box, smooth)
      : new WebGLRenderTarget(wide, wide / 2, { ...smooth, wrapS: RepeatWrapping });
    const { texture } = this.map;
    this.uniforms = {
      ...ctx.shared,
      ...air,
      ...rings,
      uToAxis: { value: toAxis },
      uTallAxis: { value: toAxis },
      uWeather: { value: look.isFine ? null : texture },
      uWeatherBox: { value: look.isFine ? texture : null },
      uCloudNoise: kit.noise,
      uEyeUp: { value: new Vector3() },
      uShell: {
        value: look.isTall
          ? new Vector2(TUNING.tall[0], TUNING.tall[1] + planets.MOST_LIFT)
          : new Vector2(...shell),
      },
      uEyeHigh: { value: 0 },
      uLayers: {
        value: clouds.layers.map((l) => new Vector4(l.base, l.top, l.thick, l.cover)),
      },
      uCloudAt: { value: new Vector3() },
      uTile: { value: tile },
      ...{ uZone: vec(zone), uBelt: vec(belt), uSpot: vec(spot), uUnder: vec(under) },
      uGas: { value: new Vector4(...gas) },
      uMetres: { value: METRES },
      uDepth: depth,
      uStarK: { value: starK },
      uHalf: { value: new Vector2() },
      uEyeAxes: { value: new Matrix3() },
      ...kit.past.ask,
      uClouds: { value: kit.target.textures[0]! },
      uCloudsAway: { value: kit.target.textures[1]! },
      uBlur: kit.blur,
    };
    const { uWeather, uWeatherBox, uCloudNoise, uCloudAt, uTile, uTallAxis } = this.uniforms;
    const { base, top } = clouds.layers[0]!;
    const uCloudHigh = { value: base + (top - base) * 0.2 };
    this.shade = {
      ...{ uWeather, uWeatherBox, uCloudNoise, uCloudAt, uTile, uCloudHigh, uTallAxis },
    };
    const defines = {
      LAYERS: clouds.layers.length,
      MAP_KM: mapKm(radius, look.isFine ? 4 * box : wide),
      ...(clouds.kind === 'bands' && { DEEP: '' }),
      LIFT: planets.MOST_LIFT.toFixed(1),
      ...(look.isFine && {
        ...{ ...cloudDefines(look, radius), FINEST: TUNING.finest.toFixed(4) },
      }),
      ...(hasAir && { HAS_AIR: '' }),
      ...(rings && { RINGS: '' }),
    };
    const make = (part: string, frag: string, more: Record<string, string | number>) => {
      const mesh = new Mesh(
        plane,
        new ShaderMaterial({
          ...{ name: `clouds-${part}-${name}`, glslVersion: GLSL3 },
          vertexShader: part === 'join' ? mapVert : skyVert,
          fragmentShader: ctx.glsl(frag),
          uniforms: { ...this.uniforms, uPixel: { value: 0.001 } },
          defines: { ...defines, ...more },
          ...{ transparent: true, depthWrite: false },
          blending: part === 'near' ? NoBlending : CustomBlending,
          ...{ blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor },
          depthTest: part !== 'near',
        }),
      );
      mesh.name = `clouds-${part}-${name}`;
      mesh.frustumCulled = false;
      return mesh;
    };
    const { half, small, fine, tall } = TUNING.steps;
    const frag = look.isTall ? tallFrag : look.isFine ? fineFrag : cloudsFrag;
    this.object = make('far', frag, { STEPS: small });
    this.join = make('join', joinFrag, {});
    this.near = make('near', frag, {
      ...{ STEPS: look.isTall ? tall : look.isFine ? fine : half, HALF: '' },
    });
    // For the speed tests, which change it.
    this.join.userData.near = this.near.material;
    this.scene.add(this.near);
  }

  /** Shown or not, `order` in the picture. */
  update(s: CloudSight, isOn: boolean, order: number): void {
    const { camera, ship, half, pixel } = s;
    const { uniforms, radius } = this;
    this.isHalf = isOn && half > TUNING.half;
    this.object.visible = isOn && !this.isHalf;
    this.join.visible = this.isHalf;
    this.object.renderOrder = this.join.renderOrder = order;
    if (!isOn) return;
    const [x, y, z] = ship.map(
      (v, k) => v + camera.position.getComponent(k) * METRES,
    ) as unknown as [number, number, number];
    const far = Math.sqrt(x * x + y * y + z * z);
    this.at.splice(0, 3, x, y, z);
    uniforms.uEyeUp.value.set(x / far, y / far, z / far);
    uniforms.uEyeHigh.value = (far - radius) / 1000;
    // Some looks into the noise are stretched, and those would jump where a period ends.
    const period = this.look.isTall ? 1e12 : this.look.tile * TUNING.period * 1000;
    uniforms.uCloudAt.value.set(x % period, y % period, z % period).multiplyScalar(1 / 1000);
    const high = Math.tan((camera.fov * Math.PI) / 360);
    uniforms.uHalf.value.set(high * camera.aspect, high);
    uniforms.uEyeAxes.value.setFromMatrix4(camera.matrixWorld);
    this.object.material.uniforms.uPixel!.value = pixel;
  }

  /** Out of the picture. */
  rest(): void {
    this.object.visible = this.join.visible = this.isHalf = false;
  }

  /** Before the picture: the map if it is not there yet, and the half-size picture if this planet is near. */
  prepare(): void {
    if (!this.object.visible && !this.isHalf) return;
    this.make();
    if (!this.isHalf) return;
    const { uPixel } = this.near.material.uniforms;
    const { kit, uniforms } = this;
    const pixel = this.object.material.uniforms.uPixel!.value;
    if (this.look.isTall) {
      const k = kit.share();
      uPixel!.value = pixel / k;
      const { uEyeAxes, uHalf } = uniforms;
      const to = kit.past.draw(this.scene, this.at, uEyeAxes.value, uHalf.value, k);
      uniforms.uClouds.value = to.textures[0]!;
      uniforms.uCloudsAway.value = to.textures[1]!;
      kit.blur.value = 2;
      return;
    }
    uPixel!.value = pixel * kit.fit();
    draw(this.kit.ctx.renderer, this.scene, this.kit.rough);
    this.kit.blur.value = this.look.isFine ? 3 : 4;
    this.kit.smoothen();
  }

  /** Draws the weather of the whole planet, once. */
  make(): void {
    this.kit.make();
    if (this.isDrawn) return;
    this.isDrawn = true;
    const { clouds, seed } = this.look;
    const rng = makeRng(seed).fork('weather');
    const { most, bands, great, storms } = TUNING.spots;
    const isBands = clouds.kind === 'bands';
    const spots = Array.from({ length: most }, (_, i) => {
      const lon = rng.range(0, 2 * Math.PI);
      const isGreat = clouds.hasGreatSpot && i === 0;
      const side = rng.chance(0.5) ? 1 : -1;
      const lat = isGreat
        ? -0.39
        : side * (isBands ? rng.range(0.25, 0.95) : rng.range(0.55, 1.05));
      const [least, widest] = isBands ? bands : storms;
      const size = isGreat ? great : rng.range(least, widest);
      const isOn = !isBands || i < clouds.spots;
      return new Vector4(
        Math.cos(lat) * Math.sin(lon),
        Math.sin(lat),
        Math.cos(lat) * Math.cos(lon),
        isOn ? size : 1e-4,
      );
    });
    const [columns, rows] = this.look.liftSize ?? [1, 1];
    this.lift ??= this.look.lift?.() ?? new Float32Array(1);
    const lift = new DataTexture(
      Uint8Array.from(this.lift, (x) => 255 * x),
      ...([columns, rows, RedFormat] as const),
    );
    lift.wrapS = RepeatWrapping;
    lift.minFilter = lift.magFilter = LinearFilter;
    lift.needsUpdate = true;
    const material = new ShaderMaterial({
      ...{ name: 'cloud-map', glslVersion: GLSL3, vertexShader: mapVert, fragmentShader: mapFrag },
      defines: {
        SPOTS: most,
        OCTAVES: this.look.isFine ? TUNING.octaves.box : TUNING.octaves.flat,
        ...(isBands && { BANDS: '' }),
        ...(this.look.isFine && { BOX: '' }),
        ...(this.look.isTall && { TALL: '' }),
      },
      depthTest: false,
      uniforms: {
        uNoise: { value: this.kit.smooth },
        uSeed: { value: new Vector3(rng.range(0, 8), rng.range(0, 8), rng.range(0, 8)) },
        uSpots: { value: spots },
        // They turn against the way that a storm turns on the same side of the equator.
        uTurns: { value: spots.map((s) => Math.sign(s.y) * (isBands ? 2.4 : -2.6)) },
        uBelts: { value: clouds.belts },
        uSun: { value: this.air.uAirSun.value.clone().applyMatrix3(this.toAxis) },
        uLocked: { value: clouds.isLocked ? 1 : 0 },
        uCover: { value: clouds.layers[0]!.cover },
        uLift: { value: lift },
        uSide: { value: 0 },
        uGreat: { value: clouds.hasGreatSpot ? 1 : 0 },
      },
    });
    const scene = new Scene();
    scene.add(new Mesh(plane, material));
    const sides = this.look.isFine ? 6 : 1;
    for (let i = 0; i < sides; i++) {
      material.uniforms.uSide!.value = i;
      draw(this.kit.ctx.renderer, scene, this.map as WebGLRenderTarget, i);
    }
    material.dispose();
    lift.dispose();
  }

  lost(): void {
    this.isDrawn = false;
  }

  dispose(): void {
    this.map.dispose();
    for (const mesh of [this.object, this.join, this.near]) {
      mesh.removeFromParent();
      mesh.material.dispose();
    }
  }
}
