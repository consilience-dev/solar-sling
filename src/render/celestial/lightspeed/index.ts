import {
  AdditiveBlending,
  BufferGeometry,
  CustomBlending,
  Float32BufferAttribute,
  GLSL3,
  Group,
  type IUniform,
  Matrix4,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  type PerspectiveCamera,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  Vector3,
  Vector4,
  type WebGLRenderer,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import { paintSky } from './bake';
import faceVert from './face.vert.glsl?raw';
import pointsFrag from './points.frag.glsl?raw';
import pointsVert from './points.vert.glsl?raw';
import skyFrag from './sky.frag.glsl?raw';
import { bowAt } from './trip';

const TUNING = {
  stars: 26_000,
  embers: 34_000,
  /** The simple form draws this share of them. */
  few: 0.3,
  /** The stars fill a tube round the line of flight: how far along it, and how wide. */
  tube: { deep: 16, near: 0.6, wide: 13 },
  /** How fast they are passed, units/s: always, and more with each level. */
  travel: { least: 0.12, more: 0.22 },
  /**
   * The two copies of the clouds: how long one lasts, s, how far it drifts outward in that time, as a power of e, how much
   * faster under full push, and how far round each new one is turned, so that none is ever seen twice running.
   */
  drift: { seconds: 22, far: 1.1, push: 1.2, turn: 2.4 },
  rise: [0.006, 0.016],
  age: 0.07,
  /** The ring answers to the push after so long, s. */
  answer: 0.35,
  /** Pixel, as an angle, for which the points have their size: that of the pictures of the look. */
  pixel: 0.0014,
  order: { sky: -600, points: -599 },
} as const;

export interface Wave {
  /** Of the ring from straight ahead, rad. */
  angle: number;
  /** Of the ring, and of the point ahead. 0 for none. */
  light: number;
  spark: number;
}

export interface LightspeedFrame {
  /** 0 at rest, 1.77 as in picture 16, 2.31 as in picture 17, higher closes the ring further. See trip.ts. */
  level: number;
  /** -1 braking hard .. 1 speeding up hard. */
  push: number;
  /** The threshold: a ring of dust thrown out from the point ahead, and the point itself while the sky is at rest. */
  wave?: Wave;
  /** Unit vector of the ship's way, world axes. */
  ahead: Vector3;
  /** What is up for it, where its axes can change from one frame to the next. Without it, it is carried along. */
  up?: Vector3;
  camera: PerspectiveCamera;
  time: number;
  dt: number;
}

export interface Lightspeed {
  /** Add it to the scene. It stands round the camera, behind everything, and covers the sky at rest as speed grows. */
  object: Group;
  /** Width of a pixel of the picture in the middle of the view, as an angle. Set it when the size or the lens changes. */
  pixel: IUniform<number>;
  /** Paints one strip. Call it once a frame, or until it says false, before the first use. */
  prepare(renderer: WebGLRenderer): boolean;
  /** What `prepare` draws, for a queue that compiles it first. */
  bakeMeshes: Mesh[];
  update(frame: LightspeedFrame): void;
  /** Fewer points, for a slower machine. The sky itself is the same. */
  setSimple(isSimple: boolean): void;
  contextRestored(): void;
  dispose(): void;
}

const value = <T>(v: T): IUniform<T> => ({ value: v });

function makePoints(): BufferGeometry {
  const { stars, embers, tube } = TUNING;
  const rng = makeRng(derive(0, 'lightspeed'));
  const total = stars + embers;
  const place = new Float32Array(total * 4);
  const light = new Float32Array(total * 2);
  // Mixed, so that the first few of them are a fair share of both.
  for (let i = 0; i < total; i++) {
    const isEmber = Math.floor((i * embers) / total) !== Math.floor(((i + 1) * embers) / total);
    const round = rng.range(0, 2 * Math.PI);
    const across = Math.sqrt(rng.range(tube.near ** 2, tube.wide ** 2));
    place.set(
      isEmber
        ? [rng.range(0, 1), round, rng.normal(), 1]
        : [across, round, rng.range(0, 2 * tube.deep), 0],
      i * 4,
    );
    light.set([rng.range(0, 1) ** 7 * 7 + 0.25, rng.range(0, 1)], i * 2);
  }
  const geometry = new BufferGeometry();
  // three.js wants one of this name to know how many there are.
  geometry.setAttribute('position', new Float32BufferAttribute(new Float32Array(total * 3), 3));
  geometry.setAttribute('aPlace', new Float32BufferAttribute(place, 4));
  geometry.setAttribute('aLight', new Float32BufferAttribute(light, 2));
  return geometry;
}

export function createLightspeed(): Lightspeed {
  const paint = paintSky();
  const shared = {
    ...{ uAhead: value(new Vector3(0, 0, -1)), uSide: value(new Vector3(1, 0, 0)) },
    ...{ uOver: value(new Vector3(0, 1, 0)), uStretch: value(1), uRing: value(1) },
    ...{ uCover: value(0), uRainbow: value(0), uPush: value(0) },
  };
  const own = {
    ...{ uUnproject: value(new Matrix4()), uBubble: value(0), uCloud: value(0) },
    ...{ uFlow: value(new Vector4(1, 1, 1, 0)), uRise: { value: [0, 0] } },
    uWave: value(new Vector3()),
    ...{ uEven: value(1), uRound: value(new Vector4(1, 0, 1, 0)) },
    ...{ uPixel: value(0.0014), uSky: value(paint.sky), uDust: value(paint.dust) },
  };
  const sky = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      ...{ glslVersion: GLSL3, transparent: true, depthWrite: false },
      ...{ blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor },
      vertexShader: faceVert.replace('0.0, 1.0)', '0.99999, 1.0)'),
      fragmentShader: skyFrag,
      uniforms: { ...shared, ...own },
    }),
  );
  sky.renderOrder = TUNING.order.sky;
  const moving = { uTravel: value(0), uAge: value(0), uPixels: value(1) };
  const points = new Points(
    makePoints(),
    new ShaderMaterial({
      ...{ glslVersion: GLSL3, transparent: true, depthWrite: false },
      ...{ blending: AdditiveBlending, premultipliedAlpha: true },
      defines: { DEEP: TUNING.tube.deep.toFixed(1) },
      vertexShader: pointsVert,
      fragmentShader: pointsFrag,
      uniforms: { ...shared, ...moving },
    }),
  );
  points.renderOrder = TUNING.order.points;
  const object = new Group();
  object.add(sky, points);
  sky.frustumCulled = points.frustumCulled = false;

  let cycles = 0.5;

  return {
    object,
    pixel: own.uPixel,
    bakeMeshes: paint.meshes,
    prepare: (renderer) => paint.next(renderer),
    update({ level, push, ahead, up, wave, camera, time, dt }) {
      const bow = bowAt(level);
      own.uWave.value.set(wave?.angle ?? 0, wave?.light ?? 0, wave?.spark ?? 0);
      object.visible = bow.cover > 0 || own.uWave.value.y + own.uWave.value.z > 0;
      const { uAhead, uSide, uOver } = shared;
      uAhead.value.copy(ahead).normalize();
      // The two others are carried along with the way, so that a turn never makes the ring spin.
      if (up) uSide.value.crossVectors(uAhead.value, up);
      uSide.value.addScaledVector(uAhead.value, -uSide.value.dot(uAhead.value));
      if (uSide.value.lengthSq() < 1e-4) uSide.value.copy(uOver.value).cross(uAhead.value);
      uSide.value.normalize();
      uOver.value.crossVectors(uSide.value, uAhead.value);
      shared.uStretch.value = bow.stretch;
      shared.uRing.value = bow.ring;
      shared.uCover.value = bow.cover;
      shared.uRainbow.value = bow.rainbow;
      own.uBubble.value = bow.bubble;
      own.uCloud.value = bow.cloud;
      const { answer, drift, travel, rise, age, tube } = TUNING;
      shared.uPush.value += (push - shared.uPush.value) * (1 - Math.exp(-dt / answer));
      cycles += (dt / drift.seconds) * (1 + drift.push * Math.max(0, shared.uPush.value));
      const [phase, other] = [cycles % 1, (cycles + 0.5) % 1];
      const weight = (p: number) => Math.sin(Math.PI * p) ** 2;
      const [one, two] = [weight(phase), weight(other)];
      own.uEven.value = 1 / Math.hypot(one, two);
      own.uFlow.value.set(
        Math.exp(drift.far * (0.5 - phase)),
        Math.exp(drift.far * (0.5 - other)),
        one,
        two,
      );
      const [a, b] = [Math.floor(cycles), Math.floor(cycles + 0.5) + 0.5].map(
        (n) => n * drift.turn,
      );
      own.uRound.value.set(Math.cos(a!), Math.sin(a!), Math.cos(b!), Math.sin(b!));
      own.uRise.value = rise.map((r) => (r * time) % 1);
      const speed = travel.least + travel.more * Math.max(0, level);
      moving.uTravel.value = (moving.uTravel.value + speed * dt) % (2 * tube.deep);
      moving.uAge.value = (moving.uAge.value + age * (1 + shared.uPush.value * 0.8) * dt) % 1;
      moving.uPixels.value = TUNING.pixel / own.uPixel.value;
      own.uUnproject.value
        .copy(camera.matrixWorld)
        .setPosition(0, 0, 0)
        .multiply(camera.projectionMatrixInverse);
    },
    setSimple(isSimple) {
      const all = TUNING.stars + TUNING.embers;
      points.geometry.setDrawRange(0, isSimple ? Math.round(all * TUNING.few) : all);
    },
    contextRestored: () => paint.restart(),
    dispose() {
      paint.dispose();
      for (const part of [sky, points]) {
        part.geometry.dispose();
        part.material.dispose();
      }
    },
  };
}
