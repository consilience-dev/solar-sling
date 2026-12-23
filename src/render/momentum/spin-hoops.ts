import {
  AdditiveBlending,
  Color,
  GLSL3,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
  TorusGeometry,
  Vector3,
} from 'three';
import type { RenderContext } from '../core/types';
import hoopFrag from './glsl/spin-hoops.frag.glsl?raw';
import hoopVert from './glsl/spin-hoops.vert.glsl?raw';

/**
 * Why the ship can stop turning where there is no air: it has wheels to push against, as spacecraft do. Three hoops of
 * light, one for each way to turn. Lights run round them against the turn, faster for a faster one. When the pilot lets
 * go, the hoop takes the ship's spin and flares while it does. A ship that does not turn shows none of it but a faint
 * line round its rim. In the units of the saucer, whose rim is about 1 from its middle.
 */
const TUNING = {
  /** Radius of the hoops for pitch, yaw and roll, clear of the prow, the side lights and the fin. */
  radius: [1.62, 1.13, 1.27] as const,
  tube: 0.024,
  shape: { across: 6, around: 128 },
  /** Lights on each hoop, and the share of the way to the next that a tail reaches back. */
  lights: 3,
  tail: 0.62,
  /** Turns of a hoop for one turn of the ship. Not so many that the lights seem to stand or run back at 60 a second. */
  gear: 1.6,
  /** Turn rate at which a hoop is fully lit, and below which there is nothing to see, rad/s. */
  rate: { none: 0.25, full: 3.5 },
  /** How fast the light follows, 1/s. */
  follow: { up: 16, down: 7 },
  /** The faint line round the rim at rest. */
  rest: 0.07,
  light: 2.4,
  /** Light added while it catches the ship: how much, and the braking that gives all of it, rad/s². */
  flare: { most: 1, brake: 14, up: 30, down: 6, calm: 0.25 },
  color: new Color(0.16, 0.55, 1),
};

type Three = [number, number, number];

const toward = (now: number, goal: number, up: number, down: number, dt: number): number =>
  now + (goal - now) * (1 - Math.exp(-(goal > now ? up : down) * dt));

export class SpinHoops {
  readonly object: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  /** How far each hoop has turned against the ship, rad, how brightly it is lit, and how hard it catches the ship. */
  readonly turned: Three = [0, 0, 0];
  readonly lit: Three = [0, 0, 0];
  readonly flare: Three = [0, 0, 0];
  private last: Three | null = null;
  private readonly power = new Vector3();
  private readonly phase = new Vector3();
  private readonly heat = new Vector3();
  private readonly way = new Vector3(1, 1, 1);

  constructor(private readonly ctx: RenderContext) {
    const { radius, tube, shape, lights, tail, color, light } = TUNING;
    const torus = new TorusGeometry(1, tube, shape.across, shape.around);
    const geometry = new InstancedBufferGeometry();
    geometry.setIndex(torus.index);
    for (const key of ['position', 'normal', 'uv'])
      geometry.setAttribute(key, torus.getAttribute(key));
    geometry.setAttribute('iAxis', new InstancedBufferAttribute(new Float32Array([0, 1, 2]), 1));
    geometry.instanceCount = 3;
    const float = (x: number) => x.toFixed(4);
    this.object = new Mesh(
      geometry,
      new ShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: hoopVert,
        fragmentShader: hoopFrag,
        uniforms: {
          uPower: { value: this.power },
          uPhase: { value: this.phase },
          uHeat: { value: this.heat },
          uWay: { value: this.way },
          uColor: { value: color.clone().multiplyScalar(light) },
        },
        defines: {
          ...{ LIGHTS: float(lights), TAIL: float(tail), REST: float(TUNING.rest) },
          RADII: `vec3(${radius.map(float).join(', ')})`,
        },
        blending: AdditiveBlending,
        transparent: true,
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
    const { gear, rate, follow, flare } = TUNING;
    const now = turn.toArray();
    const last = this.last ?? now;
    const most = flare.most * (this.ctx.quality.reducedFlashing ? flare.calm : 1);
    now.forEach((about, i) => {
      const speed = Math.abs(about);
      this.turned[i] = (this.turned[i]! - gear * about * dt) % (2 * Math.PI);
      // A tail keeps its side while the hoop runs out.
      if (speed > rate.none) this.way.setComponent(i, -Math.sign(about));
      const wanted = Math.min(1, Math.max(0, (speed - rate.none) / (rate.full - rate.none)));
      this.lit[i] = toward(this.lit[i]!, wanted, follow.up, follow.down, dt);
      const brake = dt > 0 ? Math.max(0, Math.abs(last[i]!) - speed) / dt : 0;
      const caught = most * Math.min(1, brake / flare.brake);
      this.flare[i] = toward(this.flare[i]!, caught, flare.up, flare.down, dt);
    });
    this.last = now;
    this.phase.fromArray(this.turned);
    this.power.fromArray(this.lit);
    this.heat.fromArray(this.flare);
  }

  /** Forgets the turn it was in: the next `update` shows another moment. */
  settle(): void {
    this.last = null;
    this.lit.fill(0);
    this.flare.fill(0);
  }

  dispose(): void {
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
