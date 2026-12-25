import {
  AdditiveBlending,
  type BufferGeometry,
  Color,
  DoubleSide,
  GLSL3,
  Group,
  InstancedBufferGeometry,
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
import puffsFrag from './glsl/puffs.frag.glsl?raw';
import puffsVert from './glsl/puffs.vert.glsl?raw';

/** The main drive's fire: gold and rose, so that nobody takes it for the blue thrusters. */
const TUNING = {
  length: 74,
  wide: 3.3,
  /** Without air round it the fire fans out: how much wider it is at its end. */
  spread: 3.4,
  steps: 48,
  core: new Color(1, 0.8, 0.5),
  edge: new Color(1, 0.2, 0.2),
  /** Balls of fire along it, how many of their gaps they move in a second, and their light. */
  puffs: { count: 16, flow: 1.6, light: 0.85 },
  flare: 7,
  /** Thrown ahead, the fire has the hull in front of it. It is this much stronger and wider there, and so is its glow. */
  ahead: { power: 2.3, wide: 1.6, flare: 1.15 },
  /** It sits this far behind the engine's mouth, cu, so that it covers the thrusters' blue lamp. */
  mouth: 0.9,
  /** It fades this close to the camera, cu, so that it never washes over the picture. */
  near: [3, 11] as const,
  /** Flicker: how much, and rad/s. */
  beat: [0.06, 41] as const,
};

export class MainDrive {
  readonly object = new Group();
  private readonly from = new Vector3();
  private readonly way = new Vector3();
  private readonly mouth = new Vector3();
  private readonly shared;
  private readonly wide = { value: 1 };
  private readonly long = { value: TUNING.length };
  private readonly size = { value: 1 };
  private readonly meshes: Mesh<BufferGeometry, ShaderMaterial>[];

  constructor(private readonly ctx: RenderContext) {
    const { steps, core, edge, near } = TUNING;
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
        uLength: this.long,
        uWide: this.wide,
      },
      defines: {
        NEAR: `vec2(${near.map((x) => x.toFixed(1)).join(', ')})`,
      },
    });
    const { puffs, spread } = TUNING;
    const balls = new InstancedBufferGeometry();
    const quad = new PlaneGeometry(2, 2);
    balls.setAttribute('position', quad.getAttribute('position'));
    balls.setIndex(quad.getIndex());
    balls.instanceCount = puffs.count;
    const fire = new ShaderMaterial({
      ...look,
      name: 'main-drive-fire',
      vertexShader: puffsVert,
      fragmentShader: ctx.glsl(puffsFrag),
      uniforms: plume.uniforms,
      defines: {
        ...plume.defines,
        SPREAD: spread.toFixed(2),
        PUFFS: puffs.count.toFixed(1),
        FLOW: (puffs.flow / puffs.count).toFixed(4),
        PUFF_LIGHT: puffs.light.toFixed(3),
      },
    });
    const flare = new ShaderMaterial({
      ...look,
      name: 'main-drive-flare',
      vertexShader: flareVert,
      fragmentShader: flareFrag,
      uniforms: { ...this.shared, uFrom: { value: this.mouth }, uSize: this.size },
    });
    this.meshes = [new Mesh(strip, plume), new Mesh(balls, fire), new Mesh(quad, flare)];
    for (const mesh of this.meshes) {
      mesh.frustumCulled = false;
      mesh.renderOrder = 57;
      this.object.add(mesh);
    }
    this.object.name = 'main-drive';
  }

  /**
   * The engine is at `from` and throws its fire along the unit vector `way`, while the ship flies along `course`.
   * `size` is the share of its length and its light that it shows.
   */
  update(
    from: Vector3,
    way: Vector3,
    course: Vector3,
    power: number,
    time: number,
    size = 1,
  ): void {
    const { wide, flare, beat, ahead } = TUNING;
    const isAhead = Math.max(0, way.dot(course));
    const calm = this.ctx.quality.reducedFlashing ? 0 : 1;
    const wave = 1 + calm * beat[0] * Math.sin(time * beat[1]) * Math.sin(time * beat[1] * 0.37);
    this.object.visible = power > 0;
    this.from.copy(from);
    this.way.copy(way);
    this.mouth.copy(from).addScaledVector(way, TUNING.mouth);
    this.long.value = TUNING.length * size;
    this.shared.uPower.value = power * Math.sqrt(size) * wave * (1 + (ahead.power - 1) * isAhead);
    this.shared.uClock.value = time;
    this.wide.value =
      wide * (0.5 + 0.5 * size) * (0.4 + 0.6 * power) * (1 + (ahead.wide - 1) * isAhead);
    this.size.value =
      flare * (0.5 + 0.5 * size) * (0.5 + 0.5 * power) * wave * (1 + (ahead.flare - 1) * isAhead);
  }

  dispose(): void {
    for (const { geometry, material } of this.meshes) {
      geometry.dispose();
      material.dispose();
    }
  }
}
