import {
  AdditiveBlending,
  BufferAttribute,
  Color,
  GLSL3,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
  Vector3,
} from 'three';
import { makeRng } from '@/core/prng';
import { momentum } from '@/sim';
import type { RenderContext } from '../core/types';
import { Instances } from '../cruise/marks';
import mistFrag from './glsl/mist.frag.glsl?raw';
import mistVert from './glsl/mist.vert.glsl?raw';

/**
 * Mist is a few thin wisps, never fog: nothing may come between the pilot and the rings, rocks or sky.
 * The threads lie still, so the way they slide past shows the speed, and where they end the mist ends.
 */
const TUNING = {
  /** At `full` drag, 1/s, and their light then. Thinner mist has fewer of them, and those are fainter. */
  count: 340,
  full: 0.85,
  /** The threads fill a repeating box round the ship, cu. They fade toward its sides. */
  box: 760,
  fade: { from: 0.32, to: 0.48 },
  length: [34, 95] as const,
  bend: [0.1, 0.24] as const,
  light: [0.35, 1] as const,
  gain: 0.42,
  /** They thin out round the ship, cu. */
  clear: { gone: 30, full: 90 },
  color: new Color(0.25, 0.72, 1),
  /** Gas that a star shines on. */
  warm: new Color(1, 0.42, 0.1),
  /** Half width as a share of the half length. */
  wide: 0.13,
  /** Points along a thread. */
  steps: 14,
  /** How fast a wisp waves, rad/s, and where it fades at the camera, cu. */
  shader: { drift: 0.25, close: [15, 70] as const },
};

interface Thread {
  at: Vector3;
  way: Vector3;
  half: number;
  light: number;
  phase: number;
  bend: number;
}

const wrap = (x: number, box: number): number => x - box * Math.round(x / box);

/** The thickest mist at a place in leg axes, 0 to 1. */
export function mistThere(
  mist: readonly momentum.FlightMist[],
  x: number,
  y: number,
  z: number,
): number {
  let most = 0;
  for (const m of mist) most = Math.max(most, momentum.thicknessAt(m, { x, y, z }));
  return most;
}

/** How much of the mist there is to be seen at a place, 0 to 1: the thicker it is, and the more it holds a ship back. */
export function mistSeen(
  mist: readonly momentum.FlightMist[],
  x: number,
  y: number,
  z: number,
): number {
  let most = 0;
  for (const m of mist)
    most = Math.max(most, momentum.thicknessAt(m, { x, y, z }) * Math.min(1, m.drag / TUNING.full));
  return most;
}

/** Whether the gas goes anywhere. That kind is drawn by `FlowingGas`. */
export const isFlowing = (mist: momentum.FlightMist): boolean =>
  mist.disc !== undefined || (mist.flow?.some((v) => v !== 0) ?? false);

/** Dust of a planet's ring, which `RingDust` draws. */
export const isDust = (mist: momentum.FlightMist): boolean => mist.look === 'dust';

/** What each wisp needs: middle and half length; direction and light; phase, bend, comet, warmth; width. */
export const WISP_LAYOUT = { iPlace: 4, iWay: 4, iWave: 4, iWide: 1 };

/** A mesh of soft ribbons without any in it. Its instances follow `WISP_LAYOUT`. */
export function wispMesh(ctx: RenderContext, name: string): WispMesh {
  const { steps, shader, color, warm } = TUNING;
  const geometry = new InstancedBufferGeometry();
  const position = new Float32Array((steps + 1) * 6);
  const index: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const x = (2 * i) / steps - 1;
    position.set([x, -1, 0, x, 1, 0], i * 6);
    if (i < steps) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3);
  }
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setIndex(index);
  const float = (x: number) => x.toFixed(5);
  const mesh = new Mesh(
    geometry,
    new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: mistVert,
      fragmentShader: mistFrag,
      uniforms: {
        uTime: ctx.shared.uTime,
        uColor: { value: color },
        uWarm: { value: warm },
      },
      defines: {
        DRIFT: float(shader.drift),
        CLOSE: `vec2(${shader.close.map(float).join(', ')})`,
      },
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: 2,
    }),
  );
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.renderOrder = 49;
  return mesh;
}
export type WispMesh = Mesh<InstancedBufferGeometry, ShaderMaterial>;

export class MistThreads {
  readonly object: WispMesh;
  private readonly threads: Thread[] = [];
  private readonly pool: Instances;
  private readonly mist: momentum.FlightMist[];
  private readonly place = new Vector3();

  constructor(ctx: RenderContext, leg: momentum.FlightLeg) {
    this.mist = leg.mist?.filter((m) => !isFlowing(m) && !isDust(m)) ?? [];
    const { count, box, length, bend, light } = TUNING;
    const rng = makeRng(leg.seed).fork('mist-threads');
    const inBox = () => rng.range(-box / 2, box / 2);
    for (let i = 0; i < (this.mist.length ? count : 0); i++)
      this.threads.push({
        at: new Vector3(inBox(), inBox(), inBox()),
        way: new Vector3(rng.normal(), rng.normal(), rng.normal() + 0.01).normalize(),
        half: rng.range(...length),
        light: rng.range(...light),
        phase: rng.range(0, 2 * Math.PI),
        bend: rng.range(...bend),
      });
    this.object = wispMesh(ctx, 'mist');
    this.pool = new Instances(this.object.geometry, Math.max(1, count), WISP_LAYOUT);
  }

  update(ship: Vector3): void {
    const { pool, place, mist } = this;
    const { box, fade, gain, clear, wide } = TUNING;
    pool.count = 0;
    for (const [k, { at, way, half, light, phase, bend }] of this.threads.entries()) {
      // Each thread stands still. One that is left behind becomes a new one ahead.
      place.set(wrap(at.x - ship.x, box), wrap(at.y - ship.y, box), wrap(at.z - ship.z, box));
      const away = place.length();
      const near = Math.min(1, Math.max(0, (away - clear.gone) / (clear.full - clear.gone)));
      const far = Math.min(1, Math.max(0, (fade.to - away / box) / (fade.to - fade.from)));
      place.add(ship);
      if (near * far <= 0) continue;
      const there = mistSeen(mist, place.x, place.y, -place.z);
      // The first ones are there in the thinnest mist, the last ones only in the thickest.
      const seen = near * far * there * Math.min(1, Math.max(0, there * this.threads.length - k));
      if (seen < 0.01) continue;
      const i = pool.next();
      pool.array(0).set([place.x, place.y, place.z, half], i * 4);
      pool.array(1).set([way.x, way.y, way.z, seen * light * gain], i * 4);
      pool.array(2).set([phase, bend, 0, 0], i * 4);
      pool.array(3)[i] = wide;
    }
    pool.upload();
    this.object.visible = pool.count > 0;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
