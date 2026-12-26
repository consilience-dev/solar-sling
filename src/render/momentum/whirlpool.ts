import {
  AddEquation,
  type BufferGeometry,
  Color,
  CustomBlending,
  DoubleSide,
  GLSL3,
  Group,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  Vector2,
} from 'three';
import { map, type momentum } from '@/sim';
import { FedGas, type Step, turned } from '../celestial/fed-star';
import type { LightInfo, RenderContext } from '../core/types';
import frag from './glsl/whirlpool.frag.glsl?raw';
import vert from './glsl/whirlpool.vert.glsl?raw';

/**
 * What lies round a star that is fed and has a strong field: the whirlpool, whose thick middle stops a ship, the thin
 * gas over it that a ship can fly in, the clear bowl inside its rim under a dome of curtains, and the two bright caps
 * where those strike the star. In the bowl faint marks show the plane where the star can hold a ship.
 */
const TUNING = {
  segments: 192,
  /** The caps light the haze as brightly as this for their light. */
  caps: 1.3,
  /** Their light on the ship: up to so many times as strong as before, from so much light on, in units of the star's at its face. */
  shine: { color: new Color(0.8, 0.45, 1), most: 1.8, full: 2.5 },
  /** How far the hold reaches to either side of the plane, and how far inside the rim it ends, cu. */
  groove: { high: 20, inside: 38 },
} as const;

/** Where the caps of a fed star shine on the ship, the light on it is stronger and turns to their colour. */
export function shineOfCaps(light: LightInfo, caps: number): void {
  const { color, most, full } = TUNING.shine;
  const share = Math.min(1, caps / full);
  light.color = light.color.clone().lerp(color, 0.8 * share);
  light.intensity *= 1 + (most - 1) * share;
}

/** The gas and the caps are drawn by `celestial/fed-star`. Here are the marks of the plane in the bowl. */
export class WhirlpoolView {
  readonly object = new Group();
  private readonly gas: FedGas | null = null;
  private readonly marks: Mesh<BufferGeometry, ShaderMaterial> | null = null;

  constructor(ctx: RenderContext, { whirlpool: w }: momentum.FlightLeg) {
    this.object.name = 'whirlpool';
    if (!w) return;
    const { groove, segments, caps } = TUNING;
    const end = w.rim - groove.inside;
    this.gas = new FedGas(ctx, w);
    const material = new ShaderMaterial({
      ...{ name: 'whirlpool-groove', glslVersion: GLSL3 },
      ...{ vertexShader: vert, fragmentShader: ctx.glsl(frag), side: DoubleSide },
      defines: { HIGH: groove.high.toFixed(1) },
      uniforms: {
        uEdges: { value: new Vector2(w.radius, end) },
        uCaps: { value: caps * Math.sqrt(w.caps.light) },
        uRise: { value: w.radius + map.capsRiseAt(w) },
      },
      ...{ transparent: true, depthWrite: false },
      ...{ blending: CustomBlending, blendEquation: AddEquation },
      ...{ blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor },
    });
    const plane = Array.from({ length: 13 }, (_, i): Step => {
      return [w.radius + ((end - w.radius) * i) / 12, 0, 0, 0];
    });
    const wall = [-groove.high, 0, groove.high].map((high): Step => [end, high, 0, 1]);
    this.marks = new Mesh(turned([plane, wall], segments), material);
    this.marks.name = material.name;
    this.marks.frustumCulled = false;
    this.marks.renderOrder = 48;
    this.marks.position.copy(this.gas.object.position);
    this.marks.quaternion.copy(this.gas.object.quaternion);
    this.object.add(this.gas.object, this.marks);
  }

  /** `isIn` while the ship is in the thick gas, which then opens round it. */
  update(isIn: boolean, dt: number, time: number): void {
    this.gas?.update(isIn, dt, time);
  }

  dispose(): void {
    this.object.removeFromParent();
    this.gas?.dispose();
    this.marks?.geometry.dispose();
    this.marks?.material.dispose();
  }
}
