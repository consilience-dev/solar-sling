import {
  AddEquation,
  type Color,
  CustomBlending,
  DepthTexture,
  DirectionalLight,
  FloatType,
  GLSL3,
  HalfFloatType,
  type IUniform,
  type Material,
  Mesh,
  type MeshStandardMaterial,
  NearestFilter,
  NoBlending,
  type Object3D,
  OneFactor,
  OrthographicCamera,
  PCFShadowMap,
  type PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  SpotLight,
  type Texture,
  UnsignedIntType,
  Vector2,
  Vector3,
  WebGLRenderTarget,
} from 'three';
import noise from '../../celestial/study/noise.glsl?raw';
import type { ShotContext } from '../../shots/types';
import kit from './kit.glsl?raw';

/**
 * How the story stills are lit. One frame is drawn many times, each time with one lamp at a slightly other place, and the
 * mean is taken: soft shadows, light that reaches into corners, smooth edges. In a game this is baked for what stands still.
 */
export type Lamp =
  | { kind: 'sun'; from: Vector3; spread: number; color: Color }
  | { kind: 'sky'; color: (way: Vector3, out: Color) => Color }
  | { kind: 'spot'; at: Vector3; to: Vector3; size: number; angle: number; color: Color };

export interface Still {
  scene: Scene;
  camera: PerspectiveCamera;
  lamps: Lamp[];
  /** What must cast shadows: the middle, and how far it reaches. */
  middle: Vector3;
  reach: number;
  samples: number;
  /** GLSL: `vec3 back(vec3 eye, vec3 way)`. */
  back: string;
  /** GLSL: `vec4 front(vec3 eye, vec3 way, float depth)`, light and what share of the picture it hides. */
  front?: string;
  uniforms?: Record<string, IUniform>;
  /** A picture from elsewhere that stands in the scene: light times cover, cover, and how far along the view it is. */
  layer?: { light: Texture; depth: Texture };
  exposure?: number;
  bloom?: number;
  /** Strength of the reflected sky. */
  mirrors?: number;
  /** GLSL: `vec3 lamps(vec3 way)`. Large soft lamps that are seen only in what shines, as in a photographer's studio. */
  studio?: string;
  /** Called before each sample is drawn: what moves a little there comes out soft. */
  each?: (sample: number) => void;
}

/** Shared by all materials of a still: no mirror image from the lamps that stand for the sky. */
const uSpec = { value: 1 };
/** Diffuse light of the sky comes from lamps with shadows, so the map gives reflections only. */
export function patch(m: MeshStandardMaterial, more?: MeshStandardMaterial['onBeforeCompile']) {
  // Materials that differ only here must not share one shader.
  m.customProgramCacheKey = () => more?.toString() ?? 'plain';
  m.onBeforeCompile = (s, r) => {
    s.uniforms.uSpec = uSpec;
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uSpec;')
      .replace(
        '#include <lights_fragment_maps>',
        '#include <lights_fragment_maps>\n#if defined(RE_IndirectDiffuse) && defined(USE_ENVMAP)\nirradiance *= 0.0;\n#endif',
      )
      .replace(
        '#include <aomap_fragment>',
        '#include <aomap_fragment>\nreflectedLight.directSpecular *= uSpec;',
      );
    more?.call(m, s, r);
  };
  return m;
}

const flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
const VERT =
  'out vec2 vAt; void main() { vAt = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const HEAD = `precision highp float; precision highp int; precision highp sampler2D;
  uniform mat4 uUnproject; uniform vec3 uEye; in vec2 vAt; out vec4 outColor;\n${noise}\n${kit}\n`;
const quad = (fragmentShader: string, uniforms: Record<string, IUniform>, add = false) => {
  const m = new ShaderMaterial({
    ...{ glslVersion: GLSL3, depthTest: false, depthWrite: false, transparent: true },
    ...{ vertexShader: VERT, fragmentShader, uniforms, blending: NoBlending },
  });
  if (add) {
    m.blending = CustomBlending;
    m.blendEquation = AddEquation;
    m.blendSrc = m.blendDst = OneFactor;
  }
  const scene = new Scene();
  const mesh = new Mesh(new PlaneGeometry(2, 2), m);
  mesh.frustumCulled = false;
  scene.add(mesh);
  return { scene, m };
};
/** Even points in the unit square. */
const even = (i: number): [number, number] => [
  (0.5 + i * 0.7548776662) % 1,
  (0.5 + i * 0.569840291) % 1,
];
const ball = (i: number, n: number) => {
  const y = 1 - (2 * (i + 0.5)) / n;
  const t = i * 2.399963;
  return new Vector3(Math.sqrt(1 - y * y) * Math.cos(t), y, Math.sqrt(1 - y * y) * Math.sin(t));
};

export async function develop(s: ShotContext, still: Still): Promise<void> {
  const { renderer, width: w, height: h } = s;
  const { scene, camera, lamps, middle, reach } = still;
  const samples = Math.max(8, Math.round(still.samples * (s.scale < 0.9 ? s.scale * 0.6 : 1)));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  const eye = {
    uUnproject: { value: camera.matrixWorld.clone().multiply(camera.projectionMatrixInverse) },
    uEye: { value: camera.position },
  };
  const own = { ...eye, ...still.uniforms };

  // The sky once for the picture, and once small, all round, for what mirrors it.
  const sky = quad(
    `${HEAD}${still.back}\nvoid main() { vec4 f = uUnproject * vec4(vAt, 1.0, 1.0); outColor = vec4(back(uEye, normalize(f.xyz / f.w - uEye)), 1.0); }`,
    own,
  );
  const behind = new WebGLRenderTarget(w, h, { type: HalfFloatType });
  renderer.setRenderTarget(behind);
  renderer.render(sky.scene, flat);
  const round = quad(
    `${HEAD}${still.back}\n${still.studio ?? 'vec3 lamps(vec3 d) { return vec3(0.0); }'}\nvoid main() { float a = vAt.x * 3.14159265, b = vAt.y * 1.5707963; vec3 d = vec3(cos(b) * cos(a), sin(b), cos(b) * sin(a)); outColor = vec4(min(back(uEye, d) + lamps(d), 30.0), 1.0); }`,
    own,
  );
  const around = new WebGLRenderTarget(512, 256, { type: HalfFloatType });
  renderer.setRenderTarget(around);
  renderer.render(round.scene, flat);
  const mirror: Texture = new PMREMGenerator(renderer).fromEquirectangular(around.texture).texture;
  scene.environment = mirror;
  scene.environmentIntensity = still.mirrors ?? 1;

  const depth = new DepthTexture(w, h, UnsignedIntType);
  const one = new WebGLRenderTarget(w, h, { type: HalfFloatType, depthTexture: depth });
  const sum = new WebGLRenderTarget(w, h, {
    ...{ type: FloatType, depthBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter },
  });
  const adder = quad(
    'precision highp float; uniform sampler2D tOne; uniform float uK; in vec2 vAt; out vec4 outColor; void main() { vec4 c = texture(tOne, vAt * 0.5 + 0.5); outColor = vec4(min(c.rgb, vec3(40.0)), c.a) * uK; }',
    { tOne: { value: one.texture }, uK: { value: 1 / samples } },
    true,
  );
  renderer.setClearColor(0, 0);
  renderer.setRenderTarget(sum);
  renderer.clear();

  const sun = new DirectionalLight();
  const spot = new SpotLight();
  for (const l of [sun, spot]) {
    l.castShadow = true;
    l.shadow.mapSize.set(2048, 2048);
    scene.add(l, l.target);
  }
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = reach * 0.0012;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach });
  Object.assign(sun.shadow.camera, { near: 0.1, far: reach * 4 });
  spot.shadow.normalBias = 0.012;
  spot.penumbra = 0.6;
  spot.decay = 2;
  const real = lamps.filter((l) => l.kind !== 'sky');
  const dome = lamps.find((l) => l.kind === 'sky');
  const lit = dome ? Math.ceil(samples / 2) : samples;
  const [x, y] = [new Vector3(), new Vector3()];
  for (let i = 0; i < samples; i++) {
    const isReal = i < lit;
    still.each?.(i);
    const [jx, jy] = even(i);
    camera.setViewOffset(w, h, jx - 0.5, jy - 0.5, w, h);
    const lamp = isReal ? real[i % real.length]! : dome!;
    // Each lamp has its own even walk over its own face.
    const k = isReal ? Math.floor(i / real.length) : i - lit;
    const [u, v] = even(k);
    const [r, t] = [Math.sqrt(u), v * Math.PI * 2];
    sun.visible = lamp.kind !== 'spot';
    spot.visible = lamp.kind === 'spot';
    uSpec.value = isReal ? 1 : 0;
    if (lamp.kind === 'spot') {
      y.copy(lamp.to).sub(lamp.at).normalize();
      x.set(0.31, 0.77, 0.56).cross(y).normalize();
      spot.position
        .copy(lamp.at)
        .addScaledVector(x, Math.cos(t) * r * lamp.size)
        .addScaledVector(y.cross(x), Math.sin(t) * r * lamp.size);
      spot.target.position.copy(lamp.to);
      spot.angle = lamp.angle;
      spot.color.copy(lamp.color);
      spot.intensity = (samples / lit) * real.length;
      // Depth is finest near the lamp. The bias is 12 mm at the place that is lit: a fixed one let the fire's light, from
      // 15 m away, pass through metres of wall and head.
      const far = spot.position.distanceTo(lamp.to);
      const near = Math.max(0.04, far * 0.03);
      spot.shadow.camera.near = near;
      spot.shadow.bias = (-0.012 * near) / far ** 2;
    } else {
      let gain = samples / (samples - lit);
      if (lamp.kind === 'sun') {
        x.copy(lamp.from).normalize();
        y.set(0.31, 0.77, 0.56).cross(x).normalize();
        const z = new Vector3().crossVectors(x, y);
        x.addScaledVector(y, Math.cos(t) * r * lamp.spread);
        x.addScaledVector(z, Math.sin(t) * r * lamp.spread).normalize();
        sun.color.copy(lamp.color);
        gain = (samples / lit) * real.length;
      } else {
        x.copy(ball(k, samples - lit));
        lamp.color(x, sun.color);
      }
      sun.position.copy(middle).addScaledVector(x, reach * 2);
      sun.target.position.copy(middle);
      sun.intensity = gain;
    }
    renderer.setRenderTarget(one);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.autoClear = false;
    renderer.setRenderTarget(sum);
    renderer.render(adder.scene, flat);
    renderer.autoClear = true;
    // Lets the page answer between two rounds.
    if (i % 4 === 3) await new Promise((done) => setTimeout(done));
  }
  camera.clearViewOffset();

  const last = quad(
    `${HEAD}uniform sampler2D tSum, tBack, tDepth; uniform vec2 uPixel;
    uniform sampler2D tLayer, tLayerZ; uniform float uLayer; uniform vec3 uAhead;
    ${still.front ?? 'vec4 front(vec3 eye, vec3 way, float depth) { return vec4(0.0); }'}
    void main() {
      vec2 uv = vAt * 0.5 + 0.5;
      vec4 c = texture(tSum, uv);
      vec3 all = c.rgb + texture(tBack, uv).rgb * (1.0 - clamp(c.a, 0.0, 1.0));
      vec4 guest = texture(tLayer, uv) * uLayer;
      all = all * (1.0 - guest.a) + guest.rgb;
      float z = texture(tDepth, uv).r;
      vec4 q = uUnproject * vec4(vAt, z * 2.0 - 1.0, 1.0);
      vec4 f = uUnproject * vec4(vAt, 1.0, 1.0);
      float depth = z >= 1.0 ? 1e6 : length(q.xyz / q.w - uEye);
      if (guest.a > 0.5) depth = min(depth, texture(tLayerZ, uv).r / dot(normalize(f.xyz / f.w - uEye), uAhead));
      vec4 v = front(uEye, normalize(f.xyz / f.w - uEye), depth);
      outColor = vec4(all * (1.0 - v.a) + v.rgb, 1.0);
    }`,
    {
      ...{ ...own, tSum: { value: sum.texture }, tBack: { value: behind.texture } },
      ...{ tDepth: { value: depth }, uPixel: { value: new Vector2(1 / w, 1 / h) } },
      ...{
        tLayer: { value: still.layer?.light ?? null },
        tLayerZ: { value: still.layer?.depth ?? null },
      },
      ...{
        uLayer: { value: still.layer ? 1 : 0 },
        uAhead: { value: camera.getWorldDirection(new Vector3()) },
      },
    },
  );
  s.present(last.scene, flat, { exposure: still.exposure ?? 1, bloom: still.bloom ?? 0.8 });
}

/** Everything in it casts and takes shadows. */
export function solid<T extends Object3D>(o: T): T {
  o.traverse((p) => {
    if (!(p as Mesh).isMesh) return;
    const m = [(p as Mesh).material].flat()[0] as Material;
    p.castShadow = p.receiveShadow = !m.transparent && !p.userData.isLight;
    p.frustumCulled = false;
  });
  return o;
}
