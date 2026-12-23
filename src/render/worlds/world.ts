import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  type Data3DTexture,
  GLSL3,
  Group,
  Matrix3,
  Matrix4,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  type PerspectiveCamera,
  Quaternion,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import { makeRng } from '@/core/prng';
import type { RenderContext } from '../core/types';
import { drawnRadius, type Reach } from './distance';
import airFrag from './glsl/air.frag.glsl?raw';
import surfaceFrag from './glsl/surface.frag.glsl?raw';
import worldVert from './glsl/world.vert.glsl?raw';
import airChunk from './glsl/world-air.glsl?raw';
import noiseChunk from './glsl/world-noise.glsl?raw';
import type { WorldLook } from './looks';
import { makeWorldNoise, NOISE_CELLS } from './noise';

export const TUNING = {
  /** Rings of the cap from its middle to its edge, and corners round it. */
  rings: 28,
  corners: 144,
  /** The air is drawn up to this many of its heights, and this much of it glows far out. */
  airTop: 9,
  airHaze: 0.05,
  airLight: 0.85,
  /** The air lies this much nearer than the ground, or the soft edge of the ground would hide it along the limb. */
  airNearer: 0.98,
  /** Room for the soft edge of the ground, in pixels. */
  margin: 2,
  /** After the sky, the stars and the nebulae, before everything that floats in front. */
  order: { ground: -700, air: -699 },
  night: new Color(0.012, 0.011, 0.034),
  spread: 20,
};

export interface WorldSpec {
  position: Vector3;
  /** True radius, cu: what can be hit. */
  radius: number;
  look: WorldLook;
  seed: number;
  reach: Reach;
  /** Unit vector of its north. */
  axis?: Vector3;
}

export interface WorldFrame {
  camera: PerspectiveCamera;
  time: number;
  /** Unit vector to the sun, and its light. */
  sun: Vector3;
  sunColor: Color;
}

/** One noise for all worlds of a page, given back when the last of them goes. */
const shared: { texture: Data3DTexture | null; users: number } = { texture: null, users: 0 };

/**
 * A large body in the flight: a true sphere at every distance, worked out for each pixel. There is no picture of it,
 * no coarse and fine version and so nothing to swap. Finer layers of ground fade in as a pixel gets small enough for them.
 */
export class World {
  readonly object = new Group();
  private readonly uniforms;
  private readonly ground: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly air: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly to = new Vector3();
  private readonly eye = new Vector3();
  private readonly side = new Vector3();
  private readonly up = new Vector3();
  private readonly tilt = new Quaternion();
  private readonly spin = new Matrix4();
  private readonly turn = new Matrix4();
  private readonly start: number;

  constructor(
    ctx: RenderContext,
    readonly spec: WorldSpec,
  ) {
    const { look, seed, axis } = spec;
    const rng = makeRng(seed).fork('world');
    shared.texture ??= makeWorldNoise();
    shared.users++;
    this.start = rng.range(0, 2 * Math.PI);
    this.tilt.setFromUnitVectors(
      new Vector3(0, 0, 1),
      axis ?? new Vector3(0.3, 0.9, 0.3).normalize(),
    );
    this.uniforms = {
      ...ctx.shared,
      uWorldNoise: { value: shared.texture },
      uToMiddle: { value: new Vector3() },
      uFrame: { value: new Matrix3() },
      uToGround: { value: new Matrix3() },
      uDrawn: { value: 1 },
      uPixel: { value: 0.001 },
      uSeed: {
        value: new Vector3(rng.float(), rng.float(), rng.float()).multiplyScalar(TUNING.spread),
      },
      uTints: { value: look.tints.map((hex) => new Color(hex)) },
      uNight: { value: TUNING.night },
      uClock: { value: 0 },
      uSunDir: { value: new Vector3(0, 1, 0) },
      uSunColor: { value: new Color(1, 1, 1) },
      uAirColor: { value: new Color().setRGB(...look.air) },
      uAir: { value: new Vector2(look.airAmount, look.airHeight) },
    };
    ctx.registerChunk('world_noise', noiseChunk);
    ctx.registerChunk('world_air', airChunk);
    // Every look has its own name in the library, since a name can only ever stand for one source.
    ctx.registerChunk(look.chunk, look.shader);
    const cap = makeCap();
    const make = (name: 'ground' | 'air', frag: string) => {
      const float = (x: number) => x.toFixed(5);
      const angles = { value: new Vector2() };
      const mesh = new Mesh(
        cap,
        new ShaderMaterial({
          name: `world-${name}`,
          glslVersion: GLSL3,
          vertexShader: ctx.glsl(worldVert),
          fragmentShader: ctx.glsl(frag.replace('<world_look>', `<${look.chunk}>`)),
          uniforms: { ...this.uniforms, uAngles: angles },
          defines: {
            NOISE_CELLS: float(NOISE_CELLS),
            AIR_TOP: float(TUNING.airTop),
            AIR_HAZE: float(TUNING.airHaze),
            AIR_LIGHT: float(TUNING.airLight),
            NEARER: float(name === 'air' ? TUNING.airNearer : 1),
            ...(look.hasClouds && { HAS_CLOUDS: '' }),
          },
          transparent: true,
          blending: CustomBlending,
          blendSrc: OneFactor,
          blendDst: OneMinusSrcAlphaFactor,
          depthWrite: name === 'ground',
          side: 2,
        }),
      );
      mesh.name = `world-${name}`;
      mesh.frustumCulled = false;
      mesh.renderOrder = TUNING.order[name];
      this.object.add(mesh);
      return mesh;
    };
    this.ground = make('ground', surfaceFrag);
    this.air = make('air', airFrag);
    this.air.visible = look.airAmount > 0;
  }

  /** Call after the camera and `setRelativity`. */
  update({ camera, time, sun, sunColor }: WorldFrame): void {
    const { uniforms: u, to, eye, side, up, spec } = this;
    const { look, radius, reach } = spec;
    eye.setFromMatrixPosition(camera.matrixWorld);
    to.copy(spec.position).sub(eye);
    // An eye inside the ground sees the ground from just above it.
    const distance = Math.max(to.length(), radius * 1.0005);
    to.setLength(distance);
    const drawn = drawnRadius(distance, radius, reach);
    u.uDrawn.value = drawn;
    u.uToMiddle.value.copy(to).divideScalar(drawn);
    to.normalize();
    side.set(0, 1, 0).cross(to);
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0).cross(to);
    side.normalize();
    up.crossVectors(to, side);
    u.uFrame.value.set(side.x, up.x, to.x, side.y, up.y, to.y, side.z, up.z, to.z);

    const lines = u.uResolution.value.y || 1080;
    const pixel = (2 * Math.tan((camera.fov * Math.PI) / 360)) / lines;
    u.uPixel.value = pixel;
    const far = distance / drawn;
    const edge = Math.asin(Math.min(1, 1 / far));
    const margin = TUNING.margin * pixel;
    const thick = Math.hypot(look.airHeight, far * pixel * Math.SQRT1_2);
    const top = 1 + TUNING.airTop * thick;
    this.ground.material.uniforms.uAngles!.value.set(0, Math.min(edge + margin, Math.PI / 2));
    this.air.material.uniforms.uAngles!.value.set(
      Math.max(0, edge - margin),
      // Down in the air it is all round.
      far <= top ? Math.PI : Math.asin(top / far) + margin,
    );

    const angle = this.start + (2 * Math.PI * time) / look.day;
    this.turn
      .makeRotationFromQuaternion(this.tilt)
      .multiply(this.spin.makeRotationZ(angle % (2 * Math.PI)));
    u.uToGround.value.setFromMatrix4(this.turn).transpose();
    u.uClock.value = time;
    u.uSunDir.value.copy(sun);
    u.uSunColor.value.copy(sunColor);
  }

  dispose(): void {
    this.object.removeFromParent();
    this.ground.geometry.dispose();
    this.ground.material.dispose();
    this.air.material.dispose();
    if (--shared.users === 0) {
      shared.texture?.dispose();
      shared.texture = null;
    }
  }
}

/** Rings of points from the middle (x = 0) to the edge (x = 1), y the angle round it. Closer together near the edge. */
export function makeCap(): BufferGeometry {
  const { rings, corners } = TUNING;
  const position = new Float32Array((rings + 1) * (corners + 1) * 3);
  const index: number[] = [];
  let k = 0;
  for (let r = 0; r <= rings; r++)
    for (let c = 0; c <= corners; c++) {
      position.set([1 - (1 - r / rings) ** 2, (2 * Math.PI * c) / corners, 0], k);
      k += 3;
      if (r === rings || c === corners) continue;
      const a = r * (corners + 1) + c;
      const b = a + corners + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const cap = new BufferGeometry();
  cap.setAttribute('position', new BufferAttribute(position, 3));
  cap.setIndex(index);
  return cap;
}
