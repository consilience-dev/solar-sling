import {
  Color,
  CustomBlending,
  GLSL3,
  type IUniform,
  Matrix3,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  type PerspectiveCamera,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import type { RenderContext } from '../core/types';
import tallChunk from './glsl/cloud-tall.glsl?raw';
import ringsChunk from './glsl/rings.glsl?raw';
import skyFrag from './glsl/sky.frag.glsl?raw';
import skyVert from './glsl/sky.vert.glsl?raw';
import treeShadeChunk from './glsl/tree-shade.glsl?raw';
import airChunk from './glsl/voyage-air.glsl?raw';
import depthChunk from './glsl/voyage-depth.glsl?raw';
import shadeChunk from './glsl/voyage-shade.glsl?raw';
import { type AirLook, NO_AIR } from './looks';

const TUNING = {
  steps: 16,
  /** The deepest basins lie so far below a planet's mean radius, km. */
  basin: 9,
};

export type AirUniforms = Record<
  'uAirEye' | 'uAirSun' | 'uAirSize' | 'uAirGas' | 'uAirDust' | 'uAirKept' | 'uAirThrow',
  IUniform<Vector3>
> & { uAirLight: IUniform<Color> };

/** The numbers of a planet's air, for every shader that needs them. */
export function airUniforms(look: AirLook | null, radius: number, sun: Vector3): AirUniforms {
  const { height, top, gas, dust, kept, throws } = look ?? NO_AIR;
  const vec = (v: readonly [number, number, number]) => ({ value: new Vector3(...v) });
  return {
    uAirEye: { value: new Vector3() },
    uAirSun: { value: sun },
    uAirLight: { value: new Color() },
    uAirSize: vec([radius / 1000, height, radius / 1000 + top]),
    ...{ uAirGas: vec(gas), uAirDust: vec(dust), uAirKept: vec(kept), uAirThrow: vec(throws) },
  };
}

export function registerAir(ctx: RenderContext): void {
  ctx.registerChunk('voyage-air', airChunk);
  ctx.registerChunk('voyage-depth', depthChunk);
  ctx.registerChunk('cloud-tall', tallChunk);
  ctx.registerChunk('tree-shade', treeShadeChunk);
  ctx.registerChunk('voyage-shade', shadeChunk);
  ctx.registerChunk('voyage-rings', ringsChunk);
}

/** What `airSun` in the shader gives, for the few places that the page has to know: the sun's own light at the eye. */
export function sunThrough(u: AirUniforms, out: Color): Color {
  const { x: radius, y: height } = u.uAirSize.value;
  const r = Math.max(radius, u.uAirEye.value.length());
  const c = u.uAirEye.value.dot(u.uAirSun.value) / Math.max(1e-6, u.uAirEye.value.length());
  const x = r / height;
  const thin = Math.exp(Math.min(60, (radius - r) / height));
  const k = Math.sqrt(x * 1.5708);
  let way = (height * thin * k) / (k * c + 1);
  if (c < 0) {
    const low = r * Math.sqrt(Math.max(0, 1 - c * c));
    const most = Math.exp(Math.min(30, (radius - low) / height));
    way = height * (2 * most * Math.sqrt((low / height) * 1.5708) - (thin * k) / (1 - k * c));
  }
  const gas = u.uAirGas.value;
  const dust = u.uAirDust.value;
  return out.setRGB(
    Math.exp(-(gas.x + dust.x) * way),
    Math.exp(-(gas.y + dust.y) * way),
    Math.exp(-(gas.z + dust.z) * way),
  );
}

/** The air of one planet over the sky behind it. */
export class AirSky {
  readonly object: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly half = { value: new Vector2() };
  private readonly axes = { value: new Matrix3() };

  /** `below` is how far under the radius the air goes on before anything hides it, km: deep gas has its clouds there. */
  constructor(ctx: RenderContext, name: string, uniforms: AirUniforms, below = 0) {
    this.object = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        name: `air-${name}`,
        glslVersion: GLSL3,
        vertexShader: skyVert,
        fragmentShader: ctx.glsl(skyFrag),
        uniforms: { ...ctx.shared, ...uniforms, uHalf: this.half, uEyeAxes: this.axes },
        defines: { SKY_STEPS: TUNING.steps, BASIN: (TUNING.basin + below).toFixed(1) },
        transparent: true,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
        depthWrite: false,
      }),
    );
    this.object.name = `air-${name}`;
    this.object.frustumCulled = false;
  }

  update(camera: PerspectiveCamera): void {
    const high = Math.tan((camera.fov * Math.PI) / 360);
    this.half.value.set(high * camera.aspect, high);
    this.axes.value.setFromMatrix4(camera.matrixWorld);
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
