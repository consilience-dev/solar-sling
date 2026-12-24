import {
  AdditiveBlending,
  Color,
  DoubleSide,
  GLSL3,
  Group,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { RenderContext } from '../core/types';
import flareFrag from './glsl/flare.frag.glsl?raw';
import flareVert from './glsl/flare.vert.glsl?raw';
import plumeFrag from './glsl/plume.frag.glsl?raw';
import plumeVert from './glsl/plume.vert.glsl?raw';

/** The main drive's fire: gold and rose, so that nobody takes it for the blue thrusters. */
const TUNING = {
  length: 74,
  wide: 3.3,
  steps: 48,
  core: new Color(1, 0.8, 0.5),
  edge: new Color(1, 0.2, 0.2),
  flare: 7,
  /** It fades this close to the camera, cu, so that it never washes over the picture. */
  near: [3, 11] as const,
  /** Flicker: how much, and rad/s. */
  beat: [0.06, 41] as const,
};

export class MainDrive {
  readonly object = new Group();
  private readonly from = new Vector3();
  private readonly way = new Vector3();
  private readonly shared;
  private readonly wide = { value: 1 };
  private readonly size = { value: 1 };
  private readonly meshes: Mesh<PlaneGeometry, ShaderMaterial>[];

  constructor(private readonly ctx: RenderContext) {
    const { length, steps, core, edge, near } = TUNING;
    this.shared = {
      uFrom: { value: this.from },
      uPower: { value: 0 },
      uCore: { value: core },
      uEdge: { value: edge },
      uClock: { value: 0 },
    };
    const strip = new PlaneGeometry(1, 2, steps, 2).translate(0.5, 0, 0);
    const look = {
      ...{ glslVersion: GLSL3, transparent: true, blending: AdditiveBlending },
      ...{ depthWrite: false, premultipliedAlpha: true, side: DoubleSide },
    } as const;
    const plume = new ShaderMaterial({
      ...look,
      name: 'main-drive',
      vertexShader: plumeVert,
      fragmentShader: ctx.glsl(plumeFrag),
      uniforms: {
        ...this.shared,
        uWay: { value: this.way },
        uLength: { value: length },
        uWide: this.wide,
      },
      defines: { NEAR: `vec2(${near.map((x) => x.toFixed(1)).join(', ')})` },
    });
    const flare = new ShaderMaterial({
      ...look,
      name: 'main-drive-flare',
      vertexShader: flareVert,
      fragmentShader: flareFrag,
      uniforms: { ...this.shared, uSize: this.size },
    });
    this.meshes = [new Mesh(strip, plume), new Mesh(new PlaneGeometry(2, 2), flare)];
    for (const mesh of this.meshes) {
      mesh.frustumCulled = false;
      mesh.renderOrder = 57;
      this.object.add(mesh);
    }
    this.object.name = 'main-drive';
  }

  /** The engine is at `from` and throws its fire along the unit vector `way`. */
  update(from: Vector3, way: Vector3, power: number, time: number): void {
    const { wide, flare, beat } = TUNING;
    const calm = this.ctx.quality.reducedFlashing ? 0 : 1;
    const wave = 1 + calm * beat[0] * Math.sin(time * beat[1]) * Math.sin(time * beat[1] * 0.37);
    this.object.visible = power > 0;
    this.from.copy(from);
    this.way.copy(way);
    this.shared.uPower.value = power * wave;
    this.shared.uClock.value = time;
    this.wide.value = wide * (0.4 + 0.6 * power);
    this.size.value = flare * (0.5 + 0.5 * power) * wave;
  }

  dispose(): void {
    for (const { geometry, material } of this.meshes) {
      geometry.dispose();
      material.dispose();
    }
  }
}
