import {
  AdditiveBlending,
  AmbientLight,
  BackSide,
  BoxGeometry,
  BufferGeometry,
  Color,
  CubeCamera,
  CustomBlending,
  Data3DTexture,
  DepthTexture,
  DirectionalLight,
  Float32BufferAttribute,
  GLSL3,
  Group,
  HalfFloatType,
  HemisphereLight,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  NoBlending,
  type Object3D,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  Points,
  Quaternion,
  RawShaderMaterial,
  RepeatWrapping,
  RGFormat,
  Scene,
  ShaderMaterial,
  type Texture,
  TextureLoader,
  UnsignedByteType,
  UnsignedIntType,
  Vector2,
  Vector3,
  Vector4,
  WebGLCubeRenderTarget,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import noise from '../../celestial/study/noise.glsl?raw';
import { resolveIncludes } from '../../core/glsl';
import agx from '../../post/agx.glsl?raw';
import { BloomChain } from '../../post/bloom';
import { FullscreenPass } from '../../post/fullscreen';
import safeSample from '../../post/safe-sample.glsl?raw';
import common from '../../shaders/common.glsl?raw';
import { enemyShip } from '../study/enemy-ship';
import { loft, plating } from '../study/hull';
import kit from '../study/kit.glsl?raw';
import ballFrag from './ball.frag.glsl?raw';
import ballVert from './ball.vert.glsl?raw';
import { type Ball, bursts, carried, isShown, type Style } from './bursts';
import corner from './corner.glsl?raw';
import finish from './finish.glsl?raw';
import jetFrag from './jet.frag.glsl?raw';
import jetVert from './jet.vert.glsl?raw';
import layGlsl from './lay.glsl?raw';
import { people } from './people';
import {
  beamEnd,
  beamOn,
  charge,
  clawPose,
  camera as film,
  type Look,
  SHIELD_HIT,
  type Shield,
  SUN,
  shieldAt,
  smooth,
  TANK,
  WARP_WAY,
  WHEN,
  warpStretch,
} from './script';
import sky from './sky.glsl?raw';
import sparkFrag from './spark.frag.glsl?raw';
import sparkVert from './spark.vert.glsl?raw';
import { weld } from './weld';
import { breakableShip, type HomeShip } from './wound';

/** The attack on the home ship as a scene that runs live. Every frame is drawn from the time alone. */

const TUNING = {
  near: 0.4,
  far: 24000,
  /** Size of each side of the sky's box. */
  sky: 2048,
  stars: 7000,
  shadow: { ship: 2048, claw: 2048 },
  /** How far round the home ship things cast shadows, and round the claw. */
  reach: { ship: 27, claw: 430 },
  bloom: { threshold: 1, knee: 0.5, maximum: 64, scatter: 0.82, mips: 6 },
  bloomGain: 0.9,
  /** Share of the picture's size that gas and fire are drawn at. */
  soft: 0.5,
  mostBalls: 48,
  boats: 6,
  /** The flash of its arrival is where the claw stands this long after. */
  warpSettles: 1,
};

const tex = (value: Texture | null = null) => ({ value });
/** Soft noise that repeats, in a small box: two scales of it. */
function noiseBox(): Data3DTexture {
  const n = 48;
  const rng = makeRng(derive(0, 'attack-noise'));
  const grid = (k: number) => Float32Array.from({ length: k ** 3 }, () => rng.float());
  const data = new Uint8Array(n ** 3 * 2);
  const layers = [4, 8, 16, 24].map((k) => ({ k, g: grid(k) }));
  const read = (g: Float32Array, k: number, x: number, y: number, z: number) => {
    const s = (t: number) => t * t * (3 - 2 * t);
    const [i, j, l] = [Math.floor(x), Math.floor(y), Math.floor(z)];
    const [u, v, w] = [s(x - i), s(y - j), s(z - l)];
    const at = (a: number, b: number, c: number) =>
      g[(((l + c) % k) * k + ((j + b) % k)) * k + ((i + a) % k)]!;
    const mix = (a: number, b: number, t: number) => a + (b - a) * t;
    const row = (b: number, c: number) => mix(at(0, b, c), at(1, b, c), u);
    return mix(mix(row(0, 0), row(1, 0), v), mix(row(0, 1), row(1, 1), v), w);
  };
  for (let z = 0; z < n; z++)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const s = layers.map(({ k, g }) => read(g, k, (x / n) * k, (y / n) * k, (z / n) * k));
        const i = (z * n * n + y * n + x) * 2;
        const smoothOne = s[0]! * 0.5 + s[1]! * 0.28 + s[2]! * 0.15 + s[3]! * 0.07;
        const folds = s.reduce(
          (sum, q, m) => sum + Math.abs(q * 2 - 1) * [0.5, 0.28, 0.15, 0.07][m]!,
          0,
        );
        data[i] = Math.min(255, Math.max(0, (smoothOne - 0.2) * 1.66 * 255));
        data[i + 1] = Math.min(255, folds * 1.5 * 255);
      }
  const t = new Data3DTexture(data, n, n, n);
  Object.assign(t, { format: RGFormat, type: UnsignedByteType });
  Object.assign(t, { minFilter: LinearFilter, magFilter: LinearFilter, unpackAlignment: 1 });
  t.wrapS = t.wrapT = t.wrapR = RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

/** The small ships that get away: a dart with a lit back. Its nose toward -z, 1.6 units long. */
function boats(): Mesh[] {
  const hull = plating({
    color: '#a9adb4',
    cell: 0.12,
    metal: 0.5,
    neat: 0.6,
    stripe: [0.01, 0.02, 1],
    trim: '#c04a18',
  });
  const body = loft([
    { z: -0.8, w: 0.05, t: 0.03, b: 0.04 },
    { z: -0.3, w: 0.16, t: 0.13, b: 0.09 },
    { z: 0.4, w: 0.2, t: 0.13, b: 0.11 },
    { z: 0.7, w: 0.14, t: 0.09, b: 0.08 },
  ]);
  const flame = new MeshBasicMaterial({ color: new Color(3, 7, 13) });
  return Array.from({ length: TUNING.boats }, () => {
    const m = new Mesh(body, hull);
    for (const s of [-1, 1]) {
      const pod = new Mesh(new BoxGeometry(0.08, 0.08, 0.5), hull);
      pod.position.set(s * 0.32, 0, 0.35);
      const arm = new Mesh(new BoxGeometry(0.3, 0.03, 0.2), hull);
      arm.position.set(s * 0.18, 0, 0.3);
      const tail = new Mesh(new BoxGeometry(0.06, 0.06, 0.22), flame);
      tail.position.set(s * 0.32, 0, 0.72);
      m.add(pod, arm, tail);
    }
    return m;
  });
}
const boatWay = new Vector3();
/** Where a boat is: out of the hangar in the left flank, then away past the camera's side. False before it leaves. */
function flyBoat(o: Object3D, i: number, t: number): boolean {
  const s = t - (WHEN.sweepEnd + 2.4 + i * 0.75);
  if (s < 0) return false;
  const path = (q: number, out: Vector3) => {
    const run = 1.1 * q + 1.15 * q * q;
    const side = 1.4 + 3.2 * q;
    return out.set(
      -6.2 - side * 1.2 - 0.22 * run,
      -0.55 - 0.12 * run + 0.3 * Math.sin(i * 2.4) * q,
      2.9 + ((i % 3) - 1) * 0.9 - run * (0.85 + 0.05 * (i % 4)),
    );
  };
  path(s, o.position);
  path(s + 0.05, boatWay);
  o.lookAt(o.position.clone().multiplyScalar(2).sub(boatWay));
  o.rotateZ(Math.sin(s * 1.3 + i) * 0.5);
  return true;
}

export interface Fire {
  heat: string;
  cover: string;
}
export interface Mode {
  /** `film` follows the script, the others circle one ship at rest. */
  view: 'film' | 'claw' | 'home';
  style: Style;
  /** Turns the viewer has made round what the camera looks at, and how much closer they have come. */
  turn: { x: number; y: number; zoom: number };
}

export class AttackStage {
  readonly mode: Mode = { view: 'film', style: 'mix', turn: { x: 0, y: 0, zoom: 1 } };
  readonly camera = new PerspectiveCamera(40, 16 / 9, TUNING.near, TUNING.far);
  readonly triangles: number;
  private readonly look: Look = { at: new Vector3(), to: new Vector3(), fov: 40 };
  private readonly ship: HomeShip;
  private readonly claw = new Group();
  private readonly near = new Scene();
  private readonly far = new Scene();
  private readonly back = new Scene();
  private readonly soft = new Scene();
  private readonly bright = new Scene();
  private readonly boats = boats();
  private readonly people = people();
  private readonly suns: { ship: DirectionalLight; claw: DirectionalLight };
  private readonly fill = new DirectionalLight(new Color(1.1, 0.34, 0.09), 1);
  private readonly heart = new PointLight(new Color(1, 0.16, 0.05), 0, 0, 1.4);
  private readonly fire = new PointLight(new Color(1, 0.5, 0.2), 0, 0, 1.6);
  private readonly clawTime = { value: 0 };
  private readonly clawCharge = { value: 0 };
  private readonly bursts = bursts();
  private readonly jets: InstancedBufferGeometry;
  private readonly balls: InstancedBufferGeometry;
  private readonly world: WebGLRenderTarget;
  private readonly softly = new WebGLRenderTarget(2, 2, {
    type: HalfFloatType,
    depthBuffer: false,
  });
  private readonly corners = new WebGLRenderTarget(2, 2, { depthBuffer: false });
  private readonly light = new WebGLRenderTarget(2, 2, { type: HalfFloatType, depthBuffer: false });
  private readonly bloom: BloomChain;
  private readonly corner;
  private readonly lay;
  private readonly finish;
  private readonly fx;
  private size = { w: 2, h: 2 };
  private frame = 0;
  private readonly place = new Vector3();
  private readonly pull = new Matrix4();
  private readonly way = new Quaternion();
  private readonly shield: Shield = { on: 0, press: 0, load: 0, gone: 0, since: 0 };

  constructor(
    readonly renderer: WebGLRenderer,
    skySize = TUNING.sky,
    samples = 4,
  ) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.autoClear = false;
    renderer.setClearColor(0x000000, 0);
    const { near, far, back } = this;

    this.world = new WebGLRenderTarget(2, 2, { type: HalfFloatType, samples });
    this.world.depthTexture = new DepthTexture(2, 2, UnsignedIntType);

    // The ships.
    this.ship = breakableShip();
    near.add(this.ship.group, this.people.group, ...this.boats);
    let triangles = this.ship.triangles + this.people.triangles;
    for (const { geometry, material, isLight } of weld(enemyShip(), false)) {
      triangles += geometry.getAttribute('position').count / 3;
      const mesh = new Mesh(geometry, isLight ? this.clawFire() : material);
      mesh.castShadow = mesh.receiveShadow = !isLight;
      mesh.frustumCulled = false;
      this.claw.add(mesh);
    }
    this.triangles = triangles;
    this.claw.matrixAutoUpdate = false;
    far.add(this.claw);

    // Light: the sun with a shadow map for each ship, as they are of such different size.
    const sun = (color: Color, reach: number, size: number) => {
      const l = new DirectionalLight(color, 1);
      l.castShadow = true;
      l.shadow.mapSize.set(size, size);
      l.shadow.bias = -0.0005;
      l.shadow.normalBias = reach * 0.0014;
      Object.assign(l.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach });
      Object.assign(l.shadow.camera, { near: 0.1, far: reach * 4 });
      return l;
    };
    this.suns = {
      ship: sun(new Color(4.6, 4.2, 3.7), TUNING.reach.ship, TUNING.shadow.ship),
      claw: sun(new Color(6.6, 6.0, 5.4), TUNING.reach.claw, TUNING.shadow.claw),
    };
    this.fill.position.set(-1, 0.2, 0.55);
    const cool = new DirectionalLight(new Color(0.45, 0.65, 1.2), 1);
    cool.position.set(0.2, -1, -0.3);
    near.add(this.suns.ship, this.suns.ship.target, this.fill, this.fire);
    near.add(new HemisphereLight(new Color(0.05, 0.07, 0.15), new Color(0.14, 0.2, 0.34), 1));
    far.add(this.suns.claw, this.suns.claw.target, cool, this.heart);
    far.add(new AmbientLight(new Color(0.07, 0.08, 0.15), 1));

    this.makeSky(skySize, back);

    // What is made of light.
    const range = { value: new Vector2(TUNING.near, TUNING.far) };
    const depth = tex(this.world.depthTexture);
    this.fx = {
      ...{ tDepth: depth, uRange: range, uSize: { value: new Vector2() }, uT: { value: 0 } },
      ...{
        uSun: { value: SUN },
        uEye: { value: this.camera.position },
        uFlash: { value: new Color() },
      },
      ...{ tNoise: tex(noiseBox()), tHeat: tex(), tCover: tex() },
      ...{ uPixel: { value: 0.001 }, uShutter: { value: 0.03 } },
    };
    const layer = (vertexShader: string, fragmentShader: string, isAdded: boolean) =>
      new RawShaderMaterial({
        ...{ glslVersion: GLSL3, uniforms: this.fx, depthTest: false, depthWrite: false },
        vertexShader: `precision highp float;\nprecision highp int;\nprecision highp sampler2D;\n${vertexShader}`,
        fragmentShader: `precision highp float;\nprecision highp int;\nprecision highp sampler2D;\n${fragmentShader}`,
        ...{ transparent: true, blending: isAdded ? AdditiveBlending : CustomBlending },
        ...{ blendSrc: OneFactor, blendDst: isAdded ? OneFactor : OneMinusSrcAlphaFactor },
        ...{ premultipliedAlpha: true, side: BackSide },
      });
    const instanced = (from: BufferGeometry, many: number, sizes: Record<string, number>) => {
      const g = new InstancedBufferGeometry();
      g.index = from.index;
      g.setAttribute('position', from.getAttribute('position'));
      for (const [k, n] of Object.entries(sizes))
        g.setAttribute(k, new InstancedBufferAttribute(new Float32Array(many * n), n));
      g.instanceCount = 0;
      return g;
    };
    const put = (scene: Scene, g: BufferGeometry, m: RawShaderMaterial, order: number) => {
      const mesh = new Mesh(g, m);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      scene.add(mesh);
    };
    this.jets = instanced(new BoxGeometry(2, 2, 2), this.bursts.jets.length, {
      iAt: 4,
      iWay: 4,
      iShape: 4,
      iLook: 2,
    });
    this.balls = instanced(new PlaneGeometry(2, 2).rotateY(Math.PI), TUNING.mostBalls, {
      iAt: 4,
      iLook: 4,
    });
    put(this.soft, this.jets, layer(jetVert, jetFrag, false), 1);
    put(this.soft, this.balls, layer(ballVert, ballFrag, false), 0);
    const sparks = layer(sparkVert, sparkFrag, true);
    sparks.side = 2;
    put(this.bright, this.makeSparks(), sparks, 0);

    const { mips, ...curve } = TUNING.bloom;
    this.bloom = new BloomChain((s) => resolveIncludes(s, { common, 'safe-sample': safeSample }), {
      ...curve,
      mips,
    });
    this.corner = new FullscreenPass(corner, {
      ...{ tDepth: depth, uRange: range, uTan: { value: new Vector2() } },
      ...{ uTexel: { value: new Vector2() }, uPixels: { value: 0 } },
    });
    const lights = () => Array.from({ length: 6 }, () => new Vector4());
    this.lay = new FullscreenPass(`${noise}\n${kit}\n${layGlsl}`, {
      ...{ tWorld: tex(this.world.texture), tDepth: depth, tSoft: tex(this.softly.texture) },
      ...{ tShade: tex(this.corners.texture), uUnproject: { value: new Matrix4() } },
      ...{ uEye: this.fx.uEye, uAhead: { value: new Vector3() }, uRange: range, uT: this.fx.uT },
      ...{ uSource: { value: new Vector3() }, uEnd: { value: new Vector3() }, uBeam: { value: 0 } },
      ...{ uShield: { value: 0 }, uLoad: { value: 0 }, uGone: { value: 0 }, uBlast: { value: 0 } },
      ...{ uShieldHit: { value: SHIELD_HIT }, uBlastAt: { value: TANK }, uGas: { value: 1 } },
      ...{ uPress: { value: 0 }, uSince: { value: 0 }, uWarp: { value: -9 } },
      ...{ uWarpAt: { value: new Vector3() }, uWarpWay: { value: WARP_WAY } },
      ...{
        uGlow: { value: lights() },
        uGlowTint: { value: Array.from({ length: 6 }, () => new Vector3()) },
      },
      ...{ uFade: { value: 1 }, uSun: { value: SUN }, uSunAt: { value: new Vector4() } },
    });
    this.finish = new FullscreenPass(resolveIncludes(finish, { common, agx }), {
      ...{
        tWorld: tex(this.light.texture),
        tBloom: tex(this.bloom.texture),
        uAspect: { value: 1 },
      },
      ...{ uBloom: { value: TUNING.bloomGain * this.bloom.normalise }, uExposure: { value: 1 } },
      uFrame: { value: 0 },
    });
  }

  /** The recorded fire. Without it the scene runs with jets and sparks only. */
  async loadFire(fire: Fire): Promise<void> {
    const load = new TextureLoader();
    const [heat, cover] = await Promise.all([
      load.loadAsync(fire.heat),
      load.loadAsync(fire.cover),
    ]);
    for (const t of [heat!, cover!]) {
      t.generateMipmaps = true;
      t.minFilter = LinearMipmapLinearFilter;
      this.renderer.initTexture(t);
    }
    this.fx.tHeat.value = heat!;
    this.fx.tCover.value = cover!;
  }

  /** Its fire shows through the gills. As it charges, light runs down both arms to the heart. */
  private clawFire(): ShaderMaterial {
    return new ShaderMaterial({
      glslVersion: GLSL3,
      uniforms: { uT: this.clawTime, uCharge: this.clawCharge },
      vertexShader: `in vec3 color; uniform float uT, uCharge; out vec3 vLight;
        void main() {
          float a = abs(atan(position.x, position.y)), r = length(position); bool heart = r < 24.0;
          float pulse = pow(0.5 + 0.5 * sin(a * 5.0 + uT * (2.0 + 7.0 * uCharge)), 3.0);
          vLight = color * (heart ? 0.45 + 1.3 * uCharge + 0.12 * uCharge * sin(uT * 31.0) : 0.55 + 0.35 * pulse + uCharge * (0.4 + 1.8 * pulse));
          vec3 p = heart ? position * (0.72 + 0.34 * uCharge) : position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader:
        'in vec3 vLight; out vec4 outColor; void main() { outColor = vec4(vLight, 1.0); }',
    });
  }

  /** Draws the sky once into a box, and what hulls mirror from it. */
  private makeSky(size: number, scene: Scene): void {
    const { renderer } = this;
    const uniforms = { uSun: { value: SUN } };
    const shader = (body: string) =>
      new ShaderMaterial({
        ...{ glslVersion: GLSL3, uniforms, side: BackSide, depthTest: false, blending: NoBlending },
        vertexShader:
          'out vec3 vWay; void main() { vWay = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `precision highp int; in vec3 vWay; out vec4 outColor;\n${noise}\n${kit}\n${sky}\nvoid main() { vec3 d = normalize(vWay); outColor = vec4(${body}, 1.0); }`,
      });
    const bake = (body: string, n: number) => {
      const room = new Scene();
      room.add(new Mesh(new BoxGeometry(10, 10, 10), shader(body)));
      const box = new WebGLCubeRenderTarget(n, { type: HalfFloatType, depthBuffer: false });
      new CubeCamera(0.1, 100, box).update(renderer, room);
      return box;
    };
    const seen = bake('behind(d)', size);
    // Large soft lamps that only show in polished plates, as in a photographer's studio.
    const lamps = `min(behind(d) + vec3(1.5, 1.75, 2.2) * smoothstep(0.30, 0.62, d.y) * smoothstep(1.0, 0.80, d.y) * smoothstep(0.35, -0.35, d.x)
      + vec3(2.6, 1.0, 0.35) * smoothstep(0.22, 0.05, abs(d.y - 0.05)) * smoothstep(0.55, 0.95, d.z) + vec3(0.05, 0.06, 0.10), 30.0)`;
    const mirrored = bake(lamps, 128);
    const mirror = new PMREMGenerator(renderer).fromCubemap(mirrored.texture).texture;
    this.near.environment = this.far.environment = mirror;
    this.far.environmentIntensity = 0.6;
    const dome = new Mesh(
      new BoxGeometry(2, 2, 2),
      new ShaderMaterial({
        ...{ glslVersion: GLSL3, side: BackSide, depthTest: false, depthWrite: false },
        uniforms: { tSky: { value: seen.texture } },
        vertexShader:
          'out vec3 vWay; void main() { vWay = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position * 100.0, 1.0); }',
        fragmentShader:
          'uniform samplerCube tSky; in vec3 vWay; out vec4 outColor; void main() { outColor = vec4(texture(tSky, vWay).rgb, 1.0); }',
      }),
    );
    dome.frustumCulled = false;
    dome.renderOrder = -2;
    scene.add(dome);

    const rng = makeRng(derive(0, 'attack-stars'));
    const [at, tint] = [[] as number[], [] as number[]];
    const planet = new Vector3(300, -900, 500);
    const edge = Math.cos(Math.asin(690 / planet.length()) + 0.004);
    planet.normalize();
    const p = new Vector3();
    for (let i = 0; i < TUNING.stars; i++) {
      p.set(rng.normal(), rng.normal(), rng.normal()).normalize();
      if (p.dot(planet) > edge) continue;
      at.push(p.x, p.y, p.z);
      const bright = 0.12 + 5 * rng.float() ** 9;
      const warm = rng.float();
      tint.push(bright * (1 - 0.35 * warm), bright * 0.82, bright * (0.55 + 0.45 * warm), bright);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(at, 3));
    g.setAttribute('aTint', new Float32BufferAttribute(tint, 4));
    const stars = new Points(
      g,
      new ShaderMaterial({
        ...{ glslVersion: GLSL3, depthTest: false, depthWrite: false, transparent: true },
        ...{ blending: AdditiveBlending, uniforms: { uTall: this.tall } },
        vertexShader: `in vec4 aTint; uniform float uTall; out vec3 vTint;
          void main() { float k = uTall / 1080.0, s = max(2.2, (2.0 + 1.5 * sqrt(aTint.a)) * k); vTint = aTint.rgb * 1.5;
            gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position * 100.0, 1.0); gl_PointSize = s; }`,
        fragmentShader:
          'in vec3 vTint; out vec4 outColor; void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; outColor = vec4(vTint * exp(-dot(q, q) * 3.0), 1.0); }',
      }),
    );
    stars.frustumCulled = false;
    stars.renderOrder = -1;
    scene.add(stars);
  }
  private readonly tall = { value: 1080 };

  private makeSparks(): InstancedBufferGeometry {
    const rng = makeRng(derive(0, 'attack-sparks'));
    const [from, go, life]: number[][] = [[], [], []];
    const [p, w] = [new Vector3(), new Vector3()];
    // The parts have hardly moved while most sparks leave, so sparks start from the ship at rest.
    for (const s of this.bursts.sprays)
      for (let i = 0; i < s.many; i++) {
        p.set(rng.normal(), rng.normal(), rng.normal());
        p.normalize();
        w.copy(s.way);
        if (s.wide >= 2) w.copy(p);
        else w.addScaledVector(p, s.wide * rng.float() ** 0.5).normalize();
        w.multiplyScalar(s.speed[0] + (s.speed[1] - s.speed[0]) * rng.float() ** 1.8);
        from!.push(s.at.x + p.x * 0.12, s.at.y + p.y * 0.12, s.at.z + p.z * 0.12);
        go!.push(w.x, w.y, w.z);
        const long = s.life[0] + (s.life[1] - s.life[0]) * rng.float() ** 1.5;
        const seed = 0.02 + 0.98 * rng.float();
        const size = s.size * (0.4 + 1.2 * rng.float() ** 2);
        life!.push(s.from + s.during * rng.float(), long, size, s.hot ? seed : -seed);
      }
    const g = new InstancedBufferGeometry();
    const flat = new PlaneGeometry(2, 2);
    g.index = flat.index;
    g.setAttribute('position', flat.getAttribute('position'));
    g.setAttribute('iFrom', new InstancedBufferAttribute(new Float32Array(from!), 3));
    g.setAttribute('iGo', new InstancedBufferAttribute(new Float32Array(go!), 3));
    g.setAttribute('iLife', new InstancedBufferAttribute(new Float32Array(life!), 4));
    g.instanceCount = life!.length / 4;
    return g;
  }

  resize(w: number, h: number): void {
    if (this.size.w === w && this.size.h === h) return;
    this.size = { w, h };
    const [sw, sh] = [
      Math.max(2, Math.round(w * TUNING.soft)),
      Math.max(2, Math.round(h * TUNING.soft)),
    ];
    this.world.setSize(w, h);
    this.light.setSize(w, h);
    this.softly.setSize(sw, sh);
    this.corners.setSize(sw, sh);
    this.bloom.setSize(w, h);
    this.fx.uSize.value.set(sw, sh);
    this.fx.uPixel.value = 1 / h;
    this.tall.value = h;
    this.camera.aspect = w / h;
    this.finish.uniforms.uAspect.value = w / h;
  }

  private aim(t: number, clock: number): void {
    const { look, mode, camera } = this;
    if (mode.view === 'film') film(t, look);
    else if (mode.view === 'claw') {
      clawPose(WHEN.beam, look.to, this.way);
      const a = 3.78 + 0.5 * Math.sin(clock * 0.12);
      look.at.set(Math.sin(a) * 760, -40, Math.cos(a) * 760).add(look.to);
      look.to.y += 45;
      look.fov = 44;
    } else {
      const a = -2.35 + clock * 0.1;
      look.to.set(0, 0.4, -1);
      look.at.set(Math.sin(a) * 43, 10, Math.cos(a) * 43);
      look.fov = 40;
    }
    const { x, y, zoom } = mode.turn;
    if (x !== 0 || y !== 0 || zoom !== 1) {
      const p = this.place.copy(look.at).sub(look.to);
      const far = p.length();
      const up = Math.min(1.45, Math.max(-1.45, Math.asin(p.y / far) + y));
      const round = Math.atan2(p.x, p.z) + x;
      p.set(Math.sin(round) * Math.cos(up), Math.sin(up), Math.cos(round) * Math.cos(up));
      look.at.copy(look.to).addScaledVector(p, far * zoom);
    }
    camera.position.copy(look.at);
    camera.lookAt(look.to);
    // A tall screen sees as wide as a flat one would at 3:2.
    const least = 1.5;
    const tan = Math.tan((look.fov * Math.PI) / 360) * Math.max(1, least / camera.aspect);
    camera.fov = (Math.atan(tan) * 360) / Math.PI;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  private lightUp(t: number, clock: number): void {
    const { lay, heart, fire, suns } = this;
    const u = lay.uniforms;
    const on = beamOn(t);
    const [glow, tint] = [u.uGlow.value, u.uGlowTint.value];
    for (const g of glow) g.w = 0;
    clawPose(this.mode.view === 'film' ? t : WHEN.beam, this.claw.position, this.claw.quaternion);
    this.stretch(this.mode.view === 'film' ? warpStretch(t) : 1);
    const heat = this.mode.view === 'film' ? charge(t) : 0.35;
    this.clawTime.value = this.mode.view === 'film' ? t : clock;
    this.clawCharge.value = heat;
    heart.position.copy(this.claw.position);
    heart.intensity = 5200 * (0.4 + 1.6 * heat);
    glow[0]!.set(...this.claw.position.toArray(), 16 + 20 * heat);
    tint[0]!.set(3, 0.5, 0.15).multiplyScalar(0.25 + 0.75 * heat);
    suns.claw.target.position.copy(this.claw.position);
    suns.claw.position.copy(this.claw.position).addScaledVector(SUN, TUNING.reach.claw * 2);
    suns.ship.position.copy(SUN).multiplyScalar(TUNING.reach.ship * 2);

    u.uBeam.value = on;
    u.uSource.value.copy(this.claw.position);
    beamEnd(t, u.uEnd.value);
    // Through the ship, it goes on for a way beyond.
    if (t > WHEN.pierce && on > 0) {
      glow[1]!.set(...u.uEnd.value.toArray(), 1.5 + 2.2 * Math.exp(-(t - WHEN.pierce) * 5));
      tint[1]!.set(2.6, 1.5, 0.9).multiplyScalar(0.9 + 0.2 * Math.sin(t * 53));
    }
    const shield = shieldAt(this.mode.view === 'film' ? t : 0, this.shield);
    u.uShield.value = shield.on;
    u.uPress.value = shield.press;
    u.uSince.value = shield.since;
    u.uLoad.value = shield.load;
    u.uGone.value = shield.gone;
    if (shield.press > 0.01) {
      glow[3]!.set(...SHIELD_HIT.toArray(), 2.6);
      tint[3]!.set(1.3, 1.5, 2.2).multiplyScalar(shield.press);
    }
    u.uWarp.value = this.mode.view === 'film' ? t - WHEN.warp : -9;
    clawPose(WHEN.warp + TUNING.warpSettles, u.uWarpAt.value, this.way);

    const blast = t - WHEN.blast;
    u.uBlast.value = Math.max(0, blast);
    u.uGas.value = this.mode.style === 'real' ? 1 : 0.4;
    // The lamp that stands for the brightest fire: the beam's end, then the blast.
    if (blast > 0) {
      fire.position.copy(TANK).add(this.place.set(0, 1.5, 0));
      fire.color.setRGB(1, 0.62, 0.34);
      fire.intensity = 3800 * Math.exp(-blast * 2.2) + 260 * Math.exp(-blast * 0.5);
      glow[2]!.set(TANK.x, TANK.y, TANK.z, 5);
      tint[2]!.set(2.4, 0.9, 0.3).multiplyScalar(Math.exp(-blast * 0.9));
    } else if (on > 0) {
      const isShield = t < WHEN.pierce;
      fire.position
        .copy(u.uEnd.value)
        .addScaledVector(this.place.set(-0.3, 1, -0.1), isShield ? 0 : 1.1);
      fire.color.setRGB(isShield ? 0.45 : 1, isShield ? 0.65 : 0.42, isShield ? 1 : 0.16);
      fire.intensity =
        on * (isShield ? 90 + 160 * u.uLoad.value : 34) * (1 + 0.2 * Math.sin(t * 61));
    } else {
      fire.position.set(-1, 1.6, 5);
      fire.color.setRGB(1, 0.42, 0.14);
      fire.intensity = t > WHEN.pierce ? 13 * (1 + 0.4 * Math.sin(t * 13) * Math.sin(t * 7.7)) : 0;
    }
    this.fx.uFlash.value
      .copy(fire.color)
      .multiplyScalar(blast > 0 ? 2.5 * Math.exp(-blast * 2.5) : 0.25 * on);
    u.uFade.value =
      this.mode.view === 'film' ? smooth(0, 1.2, t) * (1 - smooth(WHEN.end - 1.5, WHEN.end, t)) : 1;
  }

  /** Draws the claw longer than it is, along the way it comes. */
  private stretch(long: number): void {
    const { claw } = this;
    claw.updateMatrix();
    if (long > 1.001) {
      const [{ x, y, z }, k] = [WARP_WAY, long - 1];
      const { x: px, y: py, z: pz } = claw.position;
      claw.matrix
        .setPosition(0, 0, 0)
        .premultiply(
          this.pull.set(
            ...([1 + k * x * x, k * x * y, k * x * z, px] as const),
            ...([k * x * y, 1 + k * y * y, k * y * z, py] as const),
            ...([k * x * z, k * y * z, 1 + k * z * z, pz] as const),
            ...([0, 0, 0, 1] as const),
          ),
        );
    }
    claw.matrixWorldNeedsUpdate = true;
  }

  /** Lists the jets and the fire that show now. */
  private burn(t: number): void {
    const { jets, balls } = this;
    const poses = this.ship.uniforms.uPieces.value;
    const eye = this.camera.position;
    const [p, w] = [this.place, new Vector3()];
    let n = 0;
    const set = (g: InstancedBufferGeometry, k: string, i: number, ...v: number[]) =>
      (g.getAttribute(k) as InstancedBufferAttribute).set(v, i * v.length);
    if (this.mode.view === 'film')
      for (const j of this.bursts.jets) {
        const age = t - j.from;
        if (age <= 0 || age >= j.life) continue;
        const k = age / j.life;
        carried(j.at, j.piece, poses, p);
        w.copy(j.way);
        if (j.piece >= 0) w.transformDirection(poses[j.piece]!);
        // Pressure falls as the room empties. Flames sputter as they run out of air.
        let strong = Math.min(1, age * 7) * (1 - k) ** (j.hot ? 0.7 : 1.4);
        if (j.hot)
          strong *= 0.72 + 0.28 * Math.sin(t * 23 + j.seed * 9) * Math.sin(t * 14.3 + j.seed);
        if (j.hot && k > 0.6 && Math.sin(t * 19 + j.seed * 3) < k * 2.4 - 1.9) strong *= 0.15;
        set(jets, 'iAt', n, p.x, p.y, p.z, age);
        set(jets, 'iWay', n, w.x, w.y, w.z, j.dense);
        set(
          jets,
          'iShape',
          n,
          j.long * (j.hot ? 0.45 + 0.55 * strong : 1),
          j.mouth,
          j.spread,
          j.seed,
        );
        set(jets, 'iLook', n++, j.hot, strong);
      }
    jets.instanceCount = n;
    for (const k of ['iAt', 'iWay', 'iShape', 'iLook']) jets.getAttribute(k).needsUpdate = true;

    const seen: { b: Ball; at: Vector3; k: number; far: number }[] = [];
    if (this.mode.view === 'film' && this.fx.tHeat.value)
      for (const b of this.bursts.balls) {
        const age = t - b.from;
        if (age <= 0 || age >= b.life || !isShown(b, this.mode.style)) continue;
        const at = carried(b.at, b.piece, poses, new Vector3()).addScaledVector(b.go, age);
        seen.push({ b, at, k: age / b.life, far: at.distanceToSquared(eye) });
      }
    seen.sort((x, y) => y.far - x.far);
    seen.slice(-TUNING.mostBalls).forEach(({ b, at, k }, i) => {
      set(balls, 'iAt', i, at.x, at.y, at.z, b.size);
      set(balls, 'iLook', i, k, b.turn, b.bright, b.size);
    });
    balls.instanceCount = Math.min(seen.length, TUNING.mostBalls);
    for (const k of ['iAt', 'iLook']) balls.getAttribute(k).needsUpdate = true;
  }

  /** Draws the scene at a time, in seconds. `clock` runs on where the time stands still. */
  draw(time: number, clock = time): void {
    const { renderer, camera, mode } = this;
    const t = mode.view === 'film' ? time : 1;
    this.aim(t, clock);
    this.ship.update(t);
    this.fx.uT.value = t;
    this.lightUp(t, clock);
    this.burn(t);
    this.boats.forEach((b, i) => {
      b.visible = mode.view === 'film' && flyBoat(b, i, t);
    });
    this.people.update(mode.view === 'film' ? t : 0);
    this.ship.group.visible = mode.view !== 'claw';
    this.claw.visible = mode.view !== 'home' && (mode.view === 'claw' || t > WHEN.warp);

    renderer.setRenderTarget(this.world);
    renderer.clear();
    renderer.render(this.back, camera);
    if (this.claw.visible) renderer.render(this.far, camera);
    if (this.ship.group.visible) renderer.render(this.near, camera);

    const u = this.lay.uniforms;
    u.uUnproject.value.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
    camera.getWorldDirection(u.uAhead.value);
    const inFront = u.uAhead.value.dot(SUN) > 0 ? 1 : 0;
    const p = this.place.copy(camera.position).addScaledVector(SUN, 5000).project(camera);
    u.uSunAt.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5, inFront, 0);
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    this.corner.uniforms.uTan.value.set(tan * camera.aspect, tan);
    this.corner.render(renderer, this.corners);
    renderer.setRenderTarget(this.softly);
    renderer.clear();
    if (this.jets.instanceCount + this.balls.instanceCount > 0) renderer.render(this.soft, camera);
    this.lay.render(renderer, this.light);
    if (mode.view === 'film' && t > WHEN.warn) {
      renderer.setRenderTarget(this.light);
      renderer.render(this.bright, camera);
    }
    this.bloom.render(renderer, this.light);
    this.finish.uniforms.uFrame.value = this.frame++;
    this.finish.render(renderer, null);
  }
}
