import {
  type BufferGeometry,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  type ShaderMaterial,
  Vector2,
} from 'three';
import type { RenderContext } from '../core/types';
import { Facets, Lamp, type Paint, trimMaterial } from './trim';

/**
 * The machine that takes hold of gas: two intakes that swing out from under the rim, one on each side, and draw back
 * in when the ship leaves the gas. In the units of the saucer, whose rim is about 1 from its middle.
 */
const TUNING = {
  /** Distance ahead and radius of the shell from its lip to its tail, and of the throat from the lip inward. */
  shell: [
    [0.62, 0.3],
    [0.5, 0.345],
    [0.1, 0.27],
    [-0.45, 0.13],
    [-0.5, 0.1],
  ],
  throat: [
    [0.62, 0.3],
    [0.56, 0.25],
    [0.05, 0.12],
  ],
  sides: 18,
  /** Where it hangs, drawn in and swung out: to the side, up, and its size. */
  shut: { x: 0.45, y: -0.12, size: 0.25 },
  open: { x: 1.1, y: -0.36, size: 0.95 },
  /** Seconds to open. It draws back in a little slower. */
  seconds: { out: 0.28, in: 0.45 },
  light: { lip: 3.2, tail: 2.4, beat: 9, swing: 0.25 },
};
const SHELL = new Color('#2b2f52');
const STRIPE = new Color('#e9d3ac');
const GAS = new Color(0.25, 0.85, 1);

type P3 = [number, number, number];

function scoopGeometry(): BufferGeometry {
  const f = new Facets();
  const { shell, throat, sides } = TUNING;
  const spot = ([ahead, radius]: readonly number[], k: number): P3 => {
    const turn = (2 * Math.PI * k) / sides;
    return [radius! * Math.cos(turn), radius! * Math.sin(turn), -ahead!];
  };
  const hoop = (a: readonly number[], b: readonly number[], side: 1 | -1, paint: Paint) => {
    for (let k = 0; k < sides; k++) {
      const [x, y] = spot([0, 1], k + 0.5);
      const slope = (a[1]! - b[1]!) / Math.max(1e-3, Math.abs(a[0]! - b[0]!));
      const out: P3 = [side * x, side * y, side * Math.min(3, Math.max(-3, slope))];
      f.quad(spot(a, k), spot(a, k + 1), spot(b, k + 1), spot(b, k), out, paint);
    }
  };
  const [lip, , ...rest] = shell;
  hoop(lip!, shell[1]!, 1, { color: GAS, glow: 1, lamp: Lamp.Belly });
  hoop(shell[1]!, rest[0]!, 1, { color: STRIPE });
  hoop(rest[0]!, rest[1]!, 1, { color: SHELL });
  hoop(rest[1]!, rest[2]!, 1, { color: SHELL });
  // The tail lets the gas out again, as a light that the camera behind the ship sees.
  hoop(rest[2]!, [rest[2]![0]!, 0], 1, { color: GAS, glow: 1, lamp: Lamp.Engine });
  hoop(throat[0]!, throat[1]!, -1, { color: GAS, glow: 1, lamp: Lamp.Belly });
  hoop(throat[1]!, throat[2]!, -1, { color: GAS, glow: 0.3, lamp: Lamp.Belly });
  hoop(throat[2]!, [throat[2]![0]!, 0], -1, { color: GAS, glow: 0.5, lamp: Lamp.Belly });
  return f.build();
}

const smooth = (f: number): number => f * f * (3 - 2 * f);

export class GasScoop {
  readonly object = new Group();
  /** 0 drawn in, 1 open. */
  open = 0;
  private readonly lamps = new Vector2();
  /** Both intakes, in one draw call. */
  private readonly pods: InstancedMesh<BufferGeometry, ShaderMaterial>;
  private readonly place = new Matrix4();

  constructor(ctx: RenderContext) {
    this.pods = new InstancedMesh(scoopGeometry(), trimMaterial(ctx, this.lamps), 2);
    // They move out from the middle, and three.js would keep the bounds of the first frame.
    this.pods.frustumCulled = false;
    this.object.name = 'gas-scoop';
    this.object.add(this.pods);
    this.object.visible = false;
  }

  /** `gas` is how thick the gas is that the ship is in, 0 to 1. */
  update(gas: number, time: number, dt: number): void {
    const { shut, open, seconds, light } = TUNING;
    const step = gas > 0 ? dt / seconds.out : -dt / seconds.in;
    this.open = Math.min(1, Math.max(0, this.open + step));
    this.object.visible = this.open > 0;
    if (!this.object.visible) return;
    const f = smooth(this.open);
    const mix = (from: number, to: number) => from + (to - from) * f;
    const size = mix(shut.size, open.size);
    for (const [i, side] of [-1, 1].entries()) {
      this.place.makeScale(size, size, size);
      this.place.setPosition(side * mix(shut.x, open.x), mix(shut.y, open.y), 0);
      this.pods.setMatrixAt(i, this.place);
    }
    this.pods.instanceMatrix.needsUpdate = true;
    const wave = 1 + light.swing * Math.sin(time * light.beat);
    const power = f * (0.35 + 0.65 * gas) * wave;
    this.lamps.set(light.tail * power, light.lip * power);
  }

  dispose(): void {
    this.pods.geometry.dispose();
    this.pods.material.dispose();
    this.pods.dispose();
  }
}
