import {
  CustomBlending,
  DataTexture,
  GLSL3,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix3,
  Matrix4,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  type PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  RGFormat,
  ShaderMaterial,
  Vector2,
  Vector3,
  type Vector4,
} from 'three';
import { makeRng } from '@/core/prng';
import type { voyage } from '@/sim';
import type { RenderContext } from '../core/types';
import type { AirUniforms } from './air';
import ringsFrag from './glsl/rings.frag.glsl?raw';
import skyVert from './glsl/sky.vert.glsl?raw';
import { METRES } from './scale';

/** The rings of a planet: from where to where, how much light each part stops, and how bright its ice is. */
export interface RingLook {
  /** From the inner edge on: up to where, km, the light lost straight through, how uneven that is, and its brightness. */
  parts: readonly (readonly [to: number, tau: number, uneven: number, bright: number])[];
  from: number;
  tone: readonly [number, number, number];
}

const TUNING = {
  /** Places of the picture of the rings. One is 16 km of Saturn's. */
  columns: 4096,
  /** Widths of the ringlets, in places, and how much each counts. */
  ringlets: [
    [410, 0.3],
    [90, 0.3],
    [23, 0.25],
    [5, 0.15],
  ] as const,
};

/** Rings that were measured: edges and thickness as Voyager and Cassini found them. */
export const RINGS: Readonly<Record<string, RingLook>> = {
  saturn: {
    from: 74_500,
    parts: [
      [77_800, 0.06, 0.5, 0.3],
      [87_500, 0.1, 0.7, 0.35],
      [87_700, 0.004, 0, 0.35],
      [92_000, 0.13, 0.5, 0.4],
      // The B ring, the bright one.
      [99_000, 1.1, 0.6, 0.85],
      [104_500, 1.7, 0.7, 0.95],
      [116_500, 2.6, 0.5, 1],
      [117_580, 1.6, 0.3, 0.95],
      // The Cassini division.
      [117_930, 0.004, 0, 0.5],
      [120_300, 0.08, 0.6, 0.5],
      [122_050, 0.13, 0.4, 0.55],
      // The A ring, with the gaps of Encke and Keeler.
      [124_500, 0.95, 0.4, 0.82],
      [133_423, 0.55, 0.25, 0.8],
      [133_748, 0.003, 0, 0.8],
      [136_487, 0.6, 0.2, 0.78],
      [136_522, 0.003, 0, 0.78],
      [136_770, 0.55, 0.2, 0.78],
      [140_100, 0, 0, 0.5],
      [140_260, 0.05, 0.4, 0.5],
    ],
    tone: [0.93, 0.83, 0.69],
  },
};

/** Thickness and brightness at every place: `tau` from the look, and ringlets that nobody could list. */
export function profileOf(look: RingLook, columns: number = TUNING.columns): Float32Array {
  const rng = makeRng(77).fork('ringlets');
  const waves = TUNING.ringlets.map(([wide, much]) => {
    const knots = Array.from({ length: Math.ceil(TUNING.columns / wide) + 2 }, () =>
      rng.range(-1, 1),
    );
    return { wide, much, knots };
  });
  const to = look.parts.at(-1)![0];
  const out = new Float32Array(2 * columns);
  for (let i = 0; i < columns; i++) {
    const r = look.from + ((to - look.from) * (i + 0.5)) / columns;
    const [, tau, uneven, bright] = look.parts.find(([end]) => r < end)!;
    let wave = 0;
    for (const { wide, much, knots } of waves) {
      const x = (i / columns) * (TUNING.columns / wide);
      const n = Math.floor(x);
      const f = x - n;
      wave += much * (knots[n]! + (knots[n + 1]! - knots[n]!) * f * f * (3 - 2 * f));
    }
    out[2 * i] = tau * Math.exp(1.6 * uneven * wave);
    out[2 * i + 1] = bright * (1 + 0.4 * uneven * wave);
  }
  return out;
}

/** Turns a direction so that this axis points along y. */
export function toAxisOf(axis: Readonly<voyage.Vec> = [0, 1, 0]): Matrix3 {
  const turn = new Quaternion().setFromUnitVectors(new Vector3(...axis), new Vector3(0, 1, 0));
  return new Matrix3().setFromMatrix4(new Matrix4().makeRotationFromQuaternion(turn));
}

/** The rings of one planet over the picture, in the plane of its equator. */
export class Rings {
  readonly object: Mesh<PlaneGeometry, ShaderMaterial>;
  /** For whatever else has to know of them: the clouds under their shadow. */
  readonly shade;
  private readonly half = { value: new Vector2() };
  private readonly axes = { value: new Matrix3() };
  private readonly pixel = { value: 0.001 };
  private readonly profile: DataTexture;

  constructor(
    ctx: RenderContext,
    name: string,
    look: RingLook,
    air: AirUniforms,
    starK: number,
    depth: { value: Vector4 },
    toAxis: Matrix3,
  ) {
    // A square root, so that thin rings keep their steps in a byte.
    const profile = Uint8Array.from(profileOf(look), (x, i) =>
      Math.round(255 * Math.min(1, i % 2 ? x : Math.sqrt(x / 3))),
    );
    this.profile = new DataTexture(profile, TUNING.columns, 1, RGFormat);
    this.profile.generateMipmaps = true;
    this.profile.minFilter = LinearMipmapLinearFilter;
    this.profile.magFilter = LinearFilter;
    this.profile.needsUpdate = true;
    this.shade = {
      uRings: { value: this.profile },
      uToAxis: { value: toAxis },
      uRingsAt: { value: new Vector2(look.from, look.parts.at(-1)![0]) },
    };
    this.object = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        ...{ name: `rings-${name}`, glslVersion: GLSL3 },
        ...{ vertexShader: skyVert, fragmentShader: ctx.glsl(ringsFrag) },
        uniforms: {
          ...{ ...ctx.shared, ...air, ...this.shade },
          ...{ uHalf: this.half, uEyeAxes: this.axes, uPixel: this.pixel, uDepth: depth },
          uTone: { value: new Vector3(...look.tone) },
          ...{ uMetres: { value: METRES }, uStarK: { value: starK } },
        },
        ...{ transparent: true, depthWrite: false, blending: CustomBlending },
        ...{ blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor },
      }),
    );
    this.object.name = `rings-${name}`;
    this.object.frustumCulled = false;
  }

  update(camera: PerspectiveCamera, pixel: number, order: number): void {
    const high = Math.tan((camera.fov * Math.PI) / 360);
    this.half.value.set(high * camera.aspect, high);
    this.axes.value.setFromMatrix4(camera.matrixWorld);
    this.pixel.value = pixel;
    this.object.renderOrder = order;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.geometry.dispose();
    this.object.material.dispose();
    this.profile.dispose();
  }
}
