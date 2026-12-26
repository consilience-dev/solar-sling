import { CircleGeometry, Color, DoubleSide, GLSL3, Mesh, ShaderMaterial, Vector3 } from 'three';
import { map, type momentum } from '@/sim';
import { GAME_COLORS } from '../core/palettes';
import type { RenderContext } from '../core/types';
import irisFrag from './glsl/iris.frag.glsl?raw';
import irisVert from './glsl/iris.vert.glsl?raw';
import { isLight, isShut, placeOf } from './rings';

const TUNING = {
  /** Seconds that the blades take to open. */
  opens: 1.1,
  /** Its size in the ring: it ends inside the tube. */
  size: 0.97,
};

/** The blades that close the last gate of a course until all that has to be taken is taken. */
export class Shutter {
  readonly object: Mesh<CircleGeometry, ShaderMaterial>;
  private readonly open = { value: 1 };
  private readonly charge = { value: 0 };
  private started = false;
  /** A gate of the new look stands in its place. */
  isHidden = false;

  constructor(ctx: RenderContext, leg: momentum.FlightLeg) {
    this.object = new Mesh(
      new CircleGeometry(1, 72),
      new ShaderMaterial({
        ...{ name: 'shutter', glslVersion: GLSL3 },
        ...{ vertexShader: irisVert, fragmentShader: ctx.glsl(irisFrag), side: DoubleSide },
        uniforms: {
          ...{ uTime: ctx.shared.uTime, uOpen: this.open, uCharge: this.charge },
          ...{ uShut: { value: SHUT }, uFree: { value: GAME_COLORS.gain } },
        },
      }),
    );
    const normal = new Vector3();
    placeOf(leg.destination, this.object.position, normal);
    this.object.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), normal);
    this.object.scale.setScalar(leg.destination.radius * TUNING.size);
    this.object.visible = false;
  }

  /** How far it is open, and how much of the light it waits for is there, both 0 to 1. */
  get state(): { open: number; charge: number } {
    return { open: this.open.value, charge: this.charge.value };
  }

  /** Another moment of the flight: it is open or shut at once. */
  settle(): void {
    this.started = false;
  }

  update(leg: momentum.FlightLeg, s: momentum.FlightState, dt: number): void {
    const { open } = this;
    // Without a star to charge at there is nothing to count.
    this.charge.value = leg.gates.some(isLight) ? s.charge / map.asksOf(leg) : 0;
    if (isShut(leg, s)) open.value = 0;
    else open.value = this.started ? Math.min(1, open.value + dt / TUNING.opens) : 1;
    this.started = true;
    this.object.visible = open.value < 1 && !this.isHidden;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}

/** The colour of a gate that lets nobody through. */
export const SHUT = new Color('#ff5a36');
