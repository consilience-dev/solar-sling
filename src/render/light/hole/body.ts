import {
  AddEquation,
  CustomBlending,
  GLSL3,
  type IUniform,
  Matrix3,
  Matrix4,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  type PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  type Texture,
  Vector2,
  Vector3,
} from 'three';
import { makeGasTexture } from '../../bodies/blackhole/gasTexture';
import disc from '../../bodies/blackhole/glsl/disc.glsl?raw';
import type { RenderContext } from '../../core/types';
import screenVert from '../../cruise/sky/glsl/screen.vert.glsl?raw';
import frag from './glsl/hole.frag.glsl?raw';
import type { Lens } from './lens';

const TUNING = {
  /** Gas from the innermost safe orbit outward, horizon radii, and how hot it is there, K. */
  gas: { inner: 3, outer: 9, kelvin: 7500, gain: 2.2, saturation: 2.2, dust: 1 },
  /** The gas turns about this. A ship that comes along -z sees it nearly from its edge, and then passes over it. */
  axis: new Vector3(0.36, 0.92, 0.12).normalize(),
  /** Seconds for one turn at one horizon radius, and before a streak that is wound up gives way to a new one. */
  orbit: 9,
  turnover: 60,
  seed: [0.31, 0.73] as const,
  /** After the sky and its stars, before all that is near. */
  order: -850,
};

/** What a hole itself puts in the picture: its dark disc, and gas if it has any. */
export class HoleBody {
  readonly object: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly gas: Texture = makeGasTexture();
  private readonly own: Record<string, IUniform>;

  constructor(
    private readonly ctx: RenderContext,
    lens: Lens,
  ) {
    const { gas, axis, orbit, turnover, seed, order } = TUNING;
    ctx.registerChunk('blackhole/disc', disc);
    const turn = new Quaternion().setFromUnitVectors(axis, new Vector3(0, 0, 1));
    const { uLensAt, uLensDark } = lens.uniforms;
    this.own = {
      ...{ uLensAt, uLensDark, uEye: { value: 10 }, uPixel: { value: 0.001 } },
      uToLocal: {
        value: new Matrix3().setFromMatrix4(new Matrix4().makeRotationFromQuaternion(turn)),
      },
      ...{ uSense: { value: 1 }, uInner: { value: gas.inner }, uOuter: { value: gas.outer } },
      ...{ uDiscK: { value: gas.kelvin }, uDiscGain: { value: gas.gain } },
      ...{ uSaturation: { value: gas.saturation }, uDust: { value: gas.dust } },
      ...{ uSwirl: { value: 0 }, uSwirlColor: { value: new Vector3() } },
      ...{ uClock: { value: 0 }, uTurnover: { value: turnover } },
      uOrbitRate: { value: (2 * Math.PI) / orbit },
      uSeedShift: { value: new Vector2(...seed) },
      ...{ uFootprint: { value: 0.01 }, uGas: { value: this.gas } },
    };
    const material = new ShaderMaterial({
      name: 'light-hole',
      glslVersion: GLSL3,
      vertexShader: screenVert,
      fragmentShader: ctx.glsl(frag),
      uniforms: { ...ctx.shared, ...this.own },
      defines: { NEAR: 1 },
      transparent: true,
      // It is as far away as the sky, so the ship and the dust are in front of it.
      depthWrite: false,
      ...{ blending: CustomBlending, blendEquation: AddEquation },
      ...{ blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor },
    });
    this.object = new Mesh(new PlaneGeometry(2, 2), material);
    this.object.frustumCulled = false;
    this.object.renderOrder = order;
  }

  setGas(isLit: boolean): void {
    this.own.uDiscGain!.value = isLit ? TUNING.gas.gain : 0;
  }

  /** `r`: from the eye to the middle, horizon radii. `clock`: seconds beside the hole, for the gas. */
  update(r: number, camera: PerspectiveCamera, clock: number): void {
    this.own.uEye!.value = r;
    this.own.uClock!.value = clock;
    const { y } = this.ctx.shared.uResolution.value;
    this.own.uPixel!.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(y, 1);
  }

  dispose(): void {
    this.object.geometry.dispose();
    this.object.material.dispose();
    this.gas.dispose();
  }
}
