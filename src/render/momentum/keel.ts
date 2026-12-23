import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  GLSL3,
  Group,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three';
import type { momentum } from '@/sim';
import type { RenderContext } from '../core/types';
import bladeFrag from './glsl/keel.frag.glsl?raw';
import bladeVert from './glsl/keel.vert.glsl?raw';
import wakeFrag from './glsl/keel-wake.frag.glsl?raw';
import wakeVert from './glsl/keel-wake.vert.glsl?raw';
import type { FlightPose } from './pose';

/**
 * The keel: the elastic field drawn out into two crossed blades along the hull. The gas cannot be pushed aside by them,
 * and that is what turns the ship's way toward its nose.
 */
const TUNING = {
  /** Half their length, and how far they reach to roof and belly and to the wings, cu. The ship is about 6 cu wide. */
  long: 4.7,
  deep: 3.6,
  wide: 4.4,
  /** Half their thickness, cu: it keeps a line of light in them when they are seen from their edge. */
  thin: 0.09,
  /** They are deepest this far behind the middle, as a share of `long`. */
  aft: 0.3,
  /** The push at which they are at their brightest, cu/s². It is the bite of the model. */
  bite: 300,
  /** Light when the ship flies along its nose, and what a full push adds. */
  gain: { rest: 0.09, full: 0.65 },
  /** How fast the light follows the push, 1/s, and how small they are as they open. */
  rate: 16,
  folded: 0.55,
  /**
   * In a turn that is held the blades keep `gain` of the light that the push adds, once `after` seconds are over. They
   * come down and up again at these rates, 1/s. A push that differs by `differs` of the bite is a turn of its own.
   */
  held: { after: 1 / 3, gain: 0.5, down: 5, up: 20, differs: 0.4, none: 0.1 },
  /** The gas thrown to the outer side of a hard turn. It begins at the first share of the bite and is all there at the second. */
  wake: { from: 0.55, full: 0.95, long: 7, out: 6.5, gain: 0.6, tail: 0.8, still: 4 },
};

/** The two blades in the axes of the hull. `aBlade` is 0 for the upright one and 1 for the one from wing to wing. */
export function keelGeometry(): BufferGeometry {
  const { long, deep, wide, thin, aft } = TUNING;
  const place: number[] = [];
  const unit: number[] = [];
  const blade: number[] = [];
  const index: number[] = [];
  for (const side of [0, 1]) {
    const ball = new SphereGeometry(1, 32, 24);
    const at = ball.getAttribute('position');
    const first = place.length / 3;
    for (let i = 0; i < at.count; i++) {
      // The ball's poles become nose and tail.
      const [x, z, y] = [at.getX(i), at.getY(i), at.getZ(i)];
      // Pushes the deepest place aft, and leaves both ends where they are.
      const along = z + aft * (1 - z * z);
      // A ball is round at its ends, and a blade is pointed.
      const slim = Math.sqrt(Math.max(0, 1 - z * z));
      if (side === 0) place.push(x * thin, y * slim * deep, along * long);
      else place.push(y * slim * wide, x * thin, along * long);
      unit.push(slim > 1e-6 ? y / slim : 0, along);
      blade.push(side);
    }
    for (const k of ball.getIndex()!.array) index.push(first + k);
    ball.dispose();
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(place), 3));
  geometry.setAttribute('aUnit', new BufferAttribute(new Float32Array(unit), 2));
  geometry.setAttribute('aBlade', new BufferAttribute(new Float32Array(blade), 1));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

const clamp = (x: number) => Math.min(1, Math.max(0, x));

/** A flight as the model hands it over. A copy that is only drawn may come without its tuning. */
type Keeled = Pick<momentum.FlightState, 'keelOpen'> & {
  tuning?: Pick<momentum.FlightTuning, 'keelBite'>;
};

/** Whether the ship has a keel at all, out or folded. */
export const hasKeel = ({ tuning }: Readonly<Keeled>): boolean => tuning?.keelBite !== 0;

/** How far the keel is out, 0 to 1. The model opens and folds it also on a ship that has none, where it does nothing. */
export const keelOut = (s: Readonly<Keeled>): number => (hasKeel(s) ? s.keelOpen : 0);

export class Keel {
  readonly object = new Group();
  /** The push across the hull that is shown, toward the right wing and toward the roof, -1 to 1. */
  readonly load = new Vector2();
  private readonly blades: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly wake: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly open = { value: 0 };
  private readonly out = { value: new Vector3() };
  private readonly back = { value: new Vector3(0, 0, 1) };
  private readonly across = { value: new Vector3(0, 1, 0) };
  private readonly strength = { value: 0 };
  private readonly calm = { value: 1 };
  /** The push of the turn that is held, and for how long, s. */
  private readonly known = new Vector2();
  private heldFor = 0;
  private readonly push = new Vector3();
  private readonly right = new Vector3();

  constructor(ctx: RenderContext) {
    const { gain, wake } = TUNING;
    const { uTime } = ctx.shared;
    const material = (name: string, vertexShader: string, fragment: string, uniforms: object) =>
      new ShaderMaterial({
        ...{ name, glslVersion: GLSL3, vertexShader, fragmentShader: ctx.glsl(fragment) },
        uniforms: { uTime, ...uniforms },
        defines: { REST: gain.rest.toFixed(3), FULL: gain.full.toFixed(3) },
        ...{ transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide },
      });
    this.blades = new Mesh(
      keelGeometry(),
      material('keel-blades', bladeVert, bladeFrag, {
        ...{ uOpen: this.open, uLoad: { value: this.load }, uCalm: this.calm },
      }),
    );
    this.wake = new Mesh(
      new PlaneGeometry(1, 1, 24, 12),
      material('keel-wake', wakeVert, wakeFrag, {
        ...{ uOut: this.out, uBack: this.back, uAcross: this.across, uStrength: this.strength },
        uGain: { value: wake.gain },
      }),
    );
    for (const mesh of [this.blades, this.wake]) {
      mesh.name = mesh.material.name;
      mesh.frustumCulled = false;
      mesh.renderOrder = 55;
      this.object.add(mesh);
    }
    this.object.visible = false;
  }

  /** Nothing is left of the push of the moment before. */
  settle(): void {
    this.load.set(0, 0);
    this.known.set(0, 0);
    this.heldFor = 0;
    this.calm.value = 1;
  }

  /** How much of the load the blades show: all of it as they bite, and less while the turn is held. */
  get shows(): number {
    return this.calm.value;
  }

  private tire(dt: number): void {
    const { after, gain, down, up, differs, none } = TUNING.held;
    const { load, known, calm } = this;
    this.heldFor += dt;
    if (load.distanceTo(known) > differs) {
      // A push that only lets go is the end of a turn, and lights nothing up.
      if (load.length() > known.length() || load.dot(known) < 0) this.heldFor = 0;
      known.copy(load);
    }
    if (load.length() < none) this.heldFor = 0;
    const isHeld = this.heldFor > after;
    calm.value += ((isHeld ? gain : 1) - calm.value) * (1 - Math.exp(-(isHeld ? down : up) * dt));
  }

  /** `push` is what the keel does to the ship in this step, cu/s², and `open` runs from 0, folded, to 1. */
  update(
    pose: FlightPose,
    push: Readonly<momentum.Dir>,
    open: number,
    gas: Readonly<momentum.Dir>,
    dt: number,
  ): void {
    const { bite, rate, folded, wake } = TUNING;
    const { object, load, push: p, right, wake: sheet } = this;
    object.visible = open > 0.01;
    if (!object.visible) {
      this.settle();
      return;
    }
    const { nose, up, velocity } = pose;
    p.set(push[0], push[1], -push[2]).divideScalar(bite);
    right.crossVectors(nose, up);
    const share = 1 - Math.exp(-rate * dt);
    load.x += (p.dot(right) - load.x) * share;
    load.y += (p.dot(up) - load.y) * share;
    this.tire(dt);
    this.open.value = clamp(open);
    object.position.copy(pose.position);
    object.quaternion.copy(pose.attitude);
    this.blades.scale.setScalar(folded + (1 - folded) * this.open.value);

    const force = load.length();
    this.strength.value = open * clamp((force - wake.from) / (wake.full - wake.from));
    sheet.visible = this.strength.value > 0;
    if (!sheet.visible) return;
    // All of this in the axes of the hull: the gas goes the other way than the ship is pushed.
    const out = this.out.value.set(-load.x / force, -load.y / force, 0);
    this.across.value.set(-out.y, out.x, 0);
    const reach = Math.abs(out.y) * TUNING.wide + Math.abs(out.x) * TUNING.deep;
    this.across.value.multiplyScalar(reach * wake.tail);
    out.multiplyScalar(wake.out);
    const back = this.back.value.copy(velocity).negate();
    back.x += gas[0];
    back.y += gas[1];
    back.z -= gas[2];
    if (back.length() > wake.still) {
      // Only what runs along the hull: the way across it is in `out`.
      back.z = -Math.min(0, back.dot(nose));
    } else back.z = 0;
    back.set(0, 0, wake.long * clamp(back.z / bite));
  }

  dispose(): void {
    this.object.removeFromParent();
    for (const { geometry, material } of [this.blades, this.wake]) {
      geometry.dispose();
      material.dispose();
    }
  }
}
