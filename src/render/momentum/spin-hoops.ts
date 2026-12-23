import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  GLSL3,
  Mesh,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { RenderContext } from '../core/types';
import hoopFrag from './glsl/spin-hoops.frag.glsl?raw';
import hoopVert from './glsl/spin-hoops.vert.glsl?raw';

/**
 * Why the ship can stop turning where there is no air: it has wheels to push against, as spacecraft do. Thin bands of
 * light on the hull show them, for each way to turn. Lights run along them against the turn, faster for a faster one.
 * When a real turn is stopped the wheel takes its spin, and its brake glows once. Small corrections show nothing but a
 * faint line on the rim. In the units of the saucer, whose rim is about 1 from its middle.
 */
const TUNING = {
  /** Radius and height of the band for yaw, on the rim. */
  rim: [0.97, 0.12] as const,
  /** The bands for pitch lie this far to both sides, and those for roll this far ahead and behind: beside the dome. */
  beside: 0.63,
  behind: 0.68,
  /** Radius and height of the hull that the bands lie on, with the parts that stand on it, and of its underside. */
  top: [
    [0.6, 0.27],
    [0.72, 0.225],
    [0.86, 0.17],
    [0.95, 0.14],
    [1, 0.08],
  ] as const,
  under: [
    [0.64, -0.35],
    [0.86, -0.14],
    [1, -0.02],
  ] as const,
  /** Engine block and prow: so far to each side the bands for roll pass over them at this height. */
  block: { half: 0.6, high: 0.235 },
  thick: 0.026,
  steps: 96,
  /** Lights on each band, and the share of the way to the next that a tail reaches back. */
  lights: 3,
  tail: 0.62,
  /** Turns of a wheel for one turn of the ship. Not so many that the lights seem to stand or run back at 60 a second. */
  gear: 1.6,
  /** Turn rate below which there is nothing but the line on the rim, and at which a band is fully lit, rad/s. */
  rate: { none: 0.5, full: 5 },
  /** How fast the light follows, 1/s. */
  follow: { up: 16, down: 9 },
  /** The faint line round the rim. */
  rest: 0.3,
  light: 2.6,
  /**
   * The brake glows when less than `left` of a turn is left that was faster than `from`, rad/s. It is as strong as the
   * spin that was stopped, up to `full`. How fast it comes and goes, 1/s, and what is left of it with reduced flashing.
   */
  brake: { from: 2, full: 5.5, left: 0.35, most: 1.3, up: 30, down: 6, calm: 0.25 },
  /** The engine's amber. The field is pale and round, and nobody may take one for the other. */
  color: new Color(1, 0.3, 0.02),
  /** The dark groove that the lights run in, so that they are seen on the pale deck. */
  track: new Color(0.05, 0.03, 0.05),
};

type Three = [number, number, number];
type Line = readonly (readonly [number, number])[];

const toward = (now: number, goal: number, up: number, down: number, dt: number): number =>
  now + (goal - now) * (1 - Math.exp(-(goal > now ? up : down) * dt));

/** Height of a profile at a radius. */
function heightAt(line: Line, radius: number): number {
  const i = Math.max(1, line.findIndex(([r]) => r >= radius) + 1 || line.length) - 1;
  const [[r0, y0], [r1, y1]] = [line[Math.max(0, i - 1)]!, line[i]!];
  if (r1 === r0) return y1;
  return y0 + (y1 - y0) * Math.min(1, Math.max(0, (radius - r0) / (r1 - r0)));
}

/** A place on the band of an axis. `turn` grows by the right hand about it: 0 the ship's right, 1 up, 2 back. */
function onBand(axis: number, side: number, turn: number, out: Vector3): Vector3 {
  const { rim, top, under, beside, behind, block } = TUNING;
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  if (axis === 1) return out.set(rim[0] * s, rim[1], rim[0] * c);
  const aside = axis === 0 ? beside : behind;
  // Along the hull, and over (1) or under (-1) it.
  const [along, over] = axis === 0 ? [s, c] : [c, s];
  const far = along * Math.sqrt(1 - aside * aside);
  const radius = Math.hypot(aside, far);
  const share = 0.5 + 0.5 * Math.min(1, Math.max(-1, 6 * over));
  let high = heightAt(top, radius);
  if (axis === 2 && Math.abs(far) < block.half) high = Math.max(high, block.high);
  const y = heightAt(under, radius) * (1 - share) + high * share;
  return axis === 0 ? out.set(side * aside, y, far) : out.set(far, y, side * aside);
}

/** All bands as one thin square tube each. `aBand` is the axis and how far round it a point is, rad. */
export function bandGeometry(): BufferGeometry {
  const { steps, thick } = TUNING;
  const position: number[] = [];
  const band: number[] = [];
  const index: number[] = [];
  const [at, next, way, out, side] = Array.from({ length: 5 }, () => new Vector3()) as [
    ...[Vector3, Vector3, Vector3, Vector3, Vector3],
  ];
  for (const [axis, where] of [
    ...[
      [0, -1],
      [0, 1],
      [1, 0],
    ],
    ...[
      [2, -1],
      [2, 1],
    ],
  ] as [number, number][]) {
    const first = position.length / 3;
    for (let i = 0; i <= steps; i++) {
      const turn = (2 * Math.PI * i) / steps;
      onBand(axis, where, turn, at);
      way
        .copy(onBand(axis, where, turn + 0.01, next))
        .sub(at)
        .normalize();
      side.set(axis === 0 ? 1 : 0, axis === 1 ? 1 : 0, axis === 2 ? 1 : 0);
      out.crossVectors(way, side).normalize();
      for (const [a, b] of [
        [1, 1],
        [-1, 1],
        [-1, -1],
        [1, -1],
      ] as const) {
        next
          .copy(at)
          .addScaledVector(side, a * thick)
          .addScaledVector(out, b * thick);
        position.push(next.x, next.y, next.z);
        band.push(axis, turn);
      }
      if (i === steps) continue;
      for (let k = 0; k < 4; k++) {
        const [p, q] = [first + 4 * i + k, first + 4 * i + ((k + 1) % 4)];
        index.push(p, q, p + 4, q, q + 4, p + 4);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('aBand', new Float32BufferAttribute(band, 2));
  g.setIndex(index);
  return g;
}

export class SpinHoops {
  readonly object: Mesh<BufferGeometry, ShaderMaterial>;
  /** How far each wheel has turned against the ship, rad, how brightly its bands are lit, and how its brake glows. */
  readonly turned: Three = [0, 0, 0];
  readonly lit: Three = [0, 0, 0];
  readonly flare: Three = [0, 0, 0];
  /** The fastest of the turn that goes on, rad/s, and the glow that the brake is on its way to. */
  private readonly fastest: Three = [0, 0, 0];
  private readonly glow: Three = [0, 0, 0];
  private readonly power = new Vector3();
  private readonly phase = new Vector3();
  private readonly heat = new Vector3();
  private readonly way = new Vector3(1, 1, 1);

  constructor(private readonly ctx: RenderContext) {
    const { lights, tail, color, light, track } = TUNING;
    const float = (x: number) => x.toFixed(4);
    this.object = new Mesh(
      bandGeometry(),
      new ShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: hoopVert,
        fragmentShader: hoopFrag,
        uniforms: {
          uPower: { value: this.power },
          uPhase: { value: this.phase },
          uHeat: { value: this.heat },
          uWay: { value: this.way },
          uTrack: { value: track },
          uColor: { value: color.clone().multiplyScalar(light) },
        },
        defines: { LIGHTS: float(lights), TAIL: float(tail), REST: float(TUNING.rest) },
        transparent: true,
        side: DoubleSide,
        depthWrite: false,
      }),
    );
    this.object.name = 'spin-hoops';
    this.object.frustumCulled = false;
    // With the field, after the gas.
    this.object.renderOrder = 55;
  }

  /** `turn` is how fast the ship turns about its own right, up and back, rad/s, and `dt` real seconds. */
  update(turn: Readonly<Vector3>, dt: number): void {
    const { gear, rate, follow, brake } = TUNING;
    const most = brake.most * (this.ctx.quality.reducedFlashing ? brake.calm : 1);
    turn.toArray().forEach((about, i) => {
      const speed = Math.abs(about);
      this.turned[i] = (this.turned[i]! - gear * about * dt) % (2 * Math.PI);
      // A tail keeps its side while the wheel runs out.
      if (speed > rate.none) this.way.setComponent(i, -Math.sign(about));
      const wanted = Math.min(1, Math.max(0, (speed - rate.none) / (rate.full - rate.none)));
      this.lit[i] = toward(this.lit[i]!, wanted, follow.up, follow.down, dt);
      this.fastest[i] = Math.max(this.fastest[i]!, speed);
      this.glow[i] = this.glow[i]! * Math.exp(-brake.down * dt);
      if (speed < brake.left * this.fastest[i]!) {
        const share = (this.fastest[i]! - brake.from) / (brake.full - brake.from);
        this.glow[i] = Math.max(this.glow[i]!, most * Math.min(1, share));
        this.fastest[i] = speed;
      }
      this.flare[i] = toward(this.flare[i]!, this.glow[i]!, brake.up, brake.up, dt);
    });
    this.phase.fromArray(this.turned);
    this.power.fromArray(this.lit);
    this.heat.fromArray(this.flare);
  }

  /** Forgets the turn it was in: the next `update` shows another moment. */
  settle(): void {
    for (const list of [this.lit, this.flare, this.fastest, this.glow]) list.fill(0);
  }

  dispose(): void {
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
