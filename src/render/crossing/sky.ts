import {
  BufferAttribute,
  type BufferGeometry,
  Group,
  type Mesh,
  type Object3D,
  type PerspectiveCamera,
  type Points,
  type ShaderMaterial,
  type Vector3,
} from 'three';
import type { CruiseState, FrameInfo, LegSpec } from '@/contracts';
import type { RenderContext } from '../core/types';
import { type CruiseLayer, cruiseLayerMakers } from '../cruise/layers';
import { moveStars } from './moved-stars';

const TUNING = {
  /** Levels between which the painted darks of the sky sink to black. The point ahead stays alone. */
  dark: [1.5, 5] as const,
  /** What is left of them: space on a screen is never quite black. */
  least: 0.12,
  /** From this level clouds are smaller than a fingertip, and from the second the last coloured ring is behind the ship. */
  noClouds: 4.5,
  noSky: 11.6,
};

const clamp = (x: number) => Math.min(1, Math.max(0, x));
/** 1 where the sky is as in a system, `least` where it has gone dark. */
export const skyLight = (level: number): number => {
  const [from, to] = TUNING.dark;
  const x = clamp((level - from) / (to - from));
  return 1 - (1 - TUNING.least) * x * x * (3 - 2 * x);
};

/** The sky of one system as the flight draws it, seen at any level. */
export class LevelSky {
  readonly object = new Group();
  private readonly layers: CruiseLayer[];
  private readonly near: Points<BufferGeometry, ShaderMaterial> | undefined;
  private readonly milkyWay: Mesh<BufferGeometry, ShaderMaterial> | undefined;
  private readonly here: BufferGeometry | undefined;
  private there: BufferGeometry | null = null;
  private isDrawn = true;

  constructor(
    readonly spec: LegSpec,
    ctx: RenderContext,
    camera: PerspectiveCamera,
  ) {
    this.layers = cruiseLayerMakers(spec, ctx, camera).map((make) => make());
    this.object.add(...this.layers.map((l) => l.object));
    const find = (name: string) => this.object.getObjectByName(name) as Object3D | undefined;
    this.near = find('sky-stars') as typeof this.near;
    this.milkyWay = find('milky-way') as typeof this.milkyWay;
    this.here = this.near?.geometry;
  }

  /** Makes the constellations of a place `ly` farther along `course` ready. */
  moveOn(ly: number, course: Vector3): void {
    if (!this.here) return;
    const { aStar, aLight, position } = this.here.attributes;
    const field = { star: aStar!.array as Float32Array, light: aLight!.array as Float32Array };
    const moved = moveStars(field, ly, course, this.spec.seed);
    this.there = this.here.clone();
    this.there.setAttribute('position', position!);
    this.there.setAttribute('aStar', new BufferAttribute(moved.star, 4));
    this.there.setAttribute('aLight', new BufferAttribute(moved.light, 3));
  }

  /** `hasMoved`: the constellations of the place that `moveOn` gave. */
  update(state: CruiseState, frame: FrameInfo, level: number, hasMoved: boolean): void {
    this.isDrawn = level < TUNING.noSky;
    this.object.visible = this.isDrawn;
    for (const layer of this.layers) {
      if (!layer.object.getObjectByName('milky-way'))
        layer.object.visible = level < TUNING.noClouds;
      layer.update(state, state, frame, []);
    }
    if (this.near && this.here) this.near.geometry = (hasMoved && this.there) || this.here;
    // The darks are the picture's and not light from the scene. The sky has just set them.
    const deep = this.milkyWay?.material.uniforms.uDeep?.value;
    deep?.multiplyScalar(skyLight(level));
  }

  prepare(frame: FrameInfo, level: number): void {
    if (!this.isDrawn || level >= TUNING.noClouds) return;
    for (const layer of this.layers) layer.prepare?.(frame);
  }

  contextRestored(): void {
    for (const layer of this.layers) layer.contextRestored?.();
  }

  dispose(): void {
    this.there?.dispose();
    if (this.near && this.here) this.near.geometry = this.here;
    for (const layer of this.layers) layer.dispose();
    this.object.removeFromParent();
  }
}
