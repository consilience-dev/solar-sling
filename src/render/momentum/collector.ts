import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  GLSL3,
  Mesh,
  ShaderMaterial,
} from 'three';
import type { momentum } from '@/sim';
import type { RenderContext } from '../core/types';
import collectorFrag from './glsl/collector.frag.glsl?raw';
import collectorVert from './glsl/collector.vert.glsl?raw';

/**
 * What the ship gathers the light of a star with: a fan of panels at each side of the saucer, which open while there is
 * light to gather and a charge to fill. In the units of the saucer, whose rim is about 1 from its middle.
 */
const TUNING = {
  panels: 5,
  rows: 8,
  hinge: [0.72, 0.13, 0.2] as const,
  long: 1.25,
  wide: 0.2,
  /** The way of the foremost and the last panel from straight aside toward the tail, how they lie folded, and up, rad. */
  front: -0.45,
  back: 1.05,
  tail: 1.5,
  lift: 0.24,
  /** Seconds to open, to draw in, and to snap shut on a hit. */
  seconds: { out: 0.6, in: 0.5, snap: 0.12 },
  /** The part of the way that they are open in a shadow, where they wait for the light. */
  waits: 0.45,
  /** The light that is as bright as it gets, in shares of a full charge a second. */
  bright: 0.12,
  /** How fast the light on them follows, 1/s. */
  rate: 10,
};

type Charging = Pick<momentum.FlightState, 'charge' | 'light' | 'folded'>;

function fans(): BufferGeometry {
  const { panels, rows } = TUNING;
  const at: number[] = [];
  const index: number[] = [];
  for (const side of [-1, 1])
    for (let k = 0; k < panels; k++)
      for (let i = 0; i <= rows; i++) {
        const first = at.length / 3;
        at.push(0, i / rows, side * (1 + k), 1, i / rows, side * (1 + k));
        if (i < rows) index.push(first, first + 1, first + 2, first + 2, first + 1, first + 3);
      }
  const geometry = new BufferGeometry();
  geometry.setAttribute('aPanel', new Float32BufferAttribute(at, 3));
  // Not used as places: three.js counts the points by them.
  geometry.setAttribute('position', new Float32BufferAttribute(at, 3));
  geometry.setIndex(index);
  return geometry;
}

const smooth = (f: number): number => f * f * (3 - 2 * f);
const float = (x: number): string => x.toFixed(4);

export class LightCollector {
  readonly object: Mesh<BufferGeometry, ShaderMaterial>;
  /** 0 drawn in, 1 spread. */
  open = 0;
  private readonly out = { value: 0 };
  private readonly charge = { value: 0 };
  private readonly light = { value: 0 };

  constructor(ctx: RenderContext) {
    const { panels, hinge, long, wide, front, back, tail, lift } = TUNING;
    this.object = new Mesh(
      fans(),
      new ShaderMaterial({
        ...{ name: 'light-collector', glslVersion: GLSL3, side: DoubleSide },
        ...{ vertexShader: collectorVert, fragmentShader: ctx.glsl(collectorFrag) },
        uniforms: {
          ...{ uTime: ctx.shared.uTime, uOut: this.out },
          ...{ uCharge: this.charge, uLight: this.light },
        },
        defines: {
          ...{ PANELS: float(panels), LENGTH: float(long), WIDE: float(wide), LIFT: float(lift) },
          ...{ FRONT: float(front), BACK: float(back), TAIL: float(tail) },
          HINGE: `vec3(${hinge.map(float).join(', ')})`,
        },
      }),
    );
    this.object.name = 'light-collector';
    this.object.frustumCulled = false;
    this.object.visible = false;
  }

  /** `asks` is what the gate asks for, or 0 on a course without a star to gather light from. */
  update({ charge, light, folded }: Charging, asks: number, dt: number): void {
    const { seconds, waits, bright, rate } = TUNING;
    const isOut = folded <= 0 && charge < asks;
    const goal = isOut ? (light > 0 ? 1 : waits) : 0;
    const most = dt / (goal > this.open ? seconds.out : folded > 0 ? seconds.snap : seconds.in);
    this.open += Math.min(most, Math.max(-most, goal - this.open));
    this.object.visible = this.open > 0;
    this.out.value = smooth(this.open);
    this.charge.value = asks > 0 ? charge / asks : 0;
    const falls = Math.min(1, light / bright);
    this.light.value += (falls - this.light.value) * (1 - Math.exp(-rate * dt));
  }

  dispose(): void {
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
