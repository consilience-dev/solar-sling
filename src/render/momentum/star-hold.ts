import {
  AdditiveBlending,
  Color,
  DoubleSide,
  GLSL3,
  Group,
  type IUniform,
  Mesh,
  type PerspectiveCamera,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import type { momentum } from '@/sim';
import type { RenderContext } from '../core/types';
import frag from './glsl/star-hold.frag.glsl?raw';
import vert from './glsl/star-hold.vert.glsl?raw';
import type { Floor } from './landmark-world';
import type { FlightPose } from './pose';

/**
 * A hold on a star, as the physics thread says that it looks: the line of the sling trails behind the ship with a glow
 * at both ends, where the current enters and leaves the gas, and two bright spots on the star keep pace with the ship.
 * They are where the line of the star's field through the ship meets the face, and faint arcs lead down to them.
 */
const TUNING = {
  /** The line, cu, and half its width on a picture 1080 high, px. */
  line: { cu: 120, px: 6, gain: 4, steps: 24 },
  arc: { px: 11, gain: 3.2, steps: 48 },
  /** Half the width of a glow at an end of the line, of the near one, and of a spot on the star, cu. */
  ends: { size: 18, near: 7, gain: 3 },
  spots: { size: 85, gain: 9, above: 3 },
  /** It is there and gone within so long, s, and shows at least this much without a pull. */
  opens: 0.12,
  fades: 0.3,
  slack: 0.35,
  /** The view comes round to have the star below so many times faster than over a world. */
  haste: 5,
  current: new Color(0.55, 0.95, 1),
  hot: new Color(1, 0.42, 0.8),
};

type Part = Mesh<PlaneGeometry, ShaderMaterial>;

export class StarHold {
  readonly object = new Group();
  private readonly plane = new PlaneGeometry(1, 1);
  private readonly strips: PlaneGeometry[] = [];
  private readonly parts: Part[] = [];
  private readonly light = { value: 0 };
  private readonly picture = { value: new Vector2(1, 1) };
  private readonly middle = new Vector3();
  private readonly axis = new Vector3();
  private readonly out = new Vector3();
  private readonly wide = { value: 1 };
  private readonly ship = new Vector3();
  private readonly trail = new Vector3();
  private readonly bend = new Vector3();
  private readonly arcs = [new Vector2(), new Vector2()] as const;
  private readonly ends = [new Vector3(), new Vector3()] as const;
  private readonly spots = [
    { at: new Vector3(), face: new Vector3() },
    { at: new Vector3(), face: new Vector3() },
  ] as const;
  private readonly place: Floor = {
    ...{ middle: this.middle, radius: 1, width: 0 },
    haste: TUNING.haste,
  };

  constructor(ctx: RenderContext) {
    const { line, arc, ends, spots, current, hot } = TUNING;
    const make = (
      kind: 'LINE' | 'FIELD' | 'SPOT',
      shape: PlaneGeometry,
      color: Color,
      gain: number,
      uniforms: Record<string, IUniform>,
    ): void => {
      const material = new ShaderMaterial({
        ...{ glslVersion: GLSL3, vertexShader: vert, fragmentShader: ctx.glsl(frag) },
        ...{ transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide },
        defines: { [kind]: 1 },
        uniforms: {
          ...{ uTime: ctx.shared.uTime, uLight: this.light, uPicture: this.picture },
          ...{ uColor: { value: color }, uGain: { value: gain } },
          ...uniforms,
        },
      });
      const part = new Mesh(shape, material);
      part.name = 'star-hold';
      part.frustumCulled = false;
      part.renderOrder = 56;
      this.parts.push(part);
      this.object.add(part);
    };
    const strip = (steps: number): PlaneGeometry => {
      const made = new PlaneGeometry(1, 1, steps, 1);
      this.strips.push(made);
      return made;
    };
    make('LINE', strip(line.steps), current, line.gain, {
      ...{ uShip: { value: this.ship }, uTrail: { value: this.trail } },
      ...{ uBend: { value: this.bend }, uPx: { value: line.px } },
    });
    const curve = strip(arc.steps);
    for (const fromTo of this.arcs)
      make('FIELD', curve, hot, arc.gain, {
        ...{ uMiddle: { value: this.middle }, uAxis: { value: this.axis } },
        ...{ uOut: { value: this.out }, uWide: this.wide },
        ...{ uFromTo: { value: fromTo }, uPx: { value: arc.px } },
      });
    this.ends.forEach((at, i) => {
      make('SPOT', this.plane, current, ends.gain, {
        ...{ uAt: { value: at }, uFace: { value: new Vector3() } },
        uSize: { value: i === 0 ? ends.near : ends.size },
      });
    });
    for (const { at, face } of this.spots)
      make('SPOT', this.plane, hot, spots.gain, {
        ...{ uAt: { value: at }, uFace: { value: face }, uSize: { value: spots.size } },
      });
    this.object.visible = false;
  }

  /** The star as the floor of the view while it is held, or null. */
  floorAt(ship: Vector3, { hold }: Pick<momentum.FlightState, 'hold'>): Floor | null {
    if (!hold) return null;
    this.middle.set(hold.x, hold.y, -hold.z);
    this.place.radius = hold.radius;
    this.place.width =
      2 * Math.asin(Math.min(1, hold.radius / Math.max(1, ship.distanceTo(this.middle))));
    return this.place;
  }

  update(
    { position, velocity }: Pick<FlightPose, 'position' | 'velocity'>,
    { hold }: Pick<momentum.FlightState, 'hold'>,
    camera: PerspectiveCamera,
    dt: number,
  ): void {
    const { light, middle, axis, out, ship, trail, bend } = this;
    const { line, spots, slack, opens, fades } = TUNING;
    const wanted = hold ? slack + (1 - slack) * Math.min(1, Math.abs(hold.pull) / 1000) : 0;
    const step = dt / (hold ? opens : fades);
    light.value += Math.min(step, Math.max(-step, wanted - light.value));
    this.object.visible = light.value > 0;
    if (!hold) return;
    middle.set(hold.x, hold.y, -hold.z);
    axis.set(hold.axis[0], hold.axis[1], -hold.axis[2]);
    this.picture.value.set(1 / (540 * camera.aspect), 1 / 540);

    ship.copy(position);
    const speed = Math.max(1, velocity.length());
    const back = line.cu / speed;
    trail.copy(velocity).multiplyScalar(-back);
    // It lies on the way that the ship came, which bends to the star.
    out.copy(position).sub(middle);
    const far = out.length();
    bend.copy(out).multiplyScalar((-0.5 * hold.pull * back * back) / far);
    this.ends[0].copy(ship).addScaledVector(trail, 0.02);
    this.ends[1].copy(ship).add(trail).add(bend);

    const sine = Math.min(1, Math.max(-1, out.dot(axis) / far));
    const here = Math.asin(sine);
    out.addScaledVector(axis, -out.dot(axis)).normalize();
    const cosine = Math.cos(here);
    // A line of the field: its distance from the middle goes with the square of the cosine of the latitude.
    this.wide.value = far / (cosine * cosine);
    const foot = Math.acos(Math.min(1, Math.sqrt(hold.radius / this.wide.value)));
    this.arcs.forEach((fromTo, i) => {
      const lat = i === 0 ? foot : -foot;
      fromTo.set(here, lat);
      const { at, face } = this.spots[i]!;
      face.copy(out).multiplyScalar(Math.cos(lat)).addScaledVector(axis, Math.sin(lat));
      at.copy(middle).addScaledVector(face, hold.radius + spots.above);
    });
  }

  clear(): void {
    this.light.value = 0;
    this.object.visible = false;
  }

  dispose(): void {
    this.object.removeFromParent();
    for (const { material } of this.parts) material.dispose();
    for (const shape of [this.plane, ...this.strips]) shape.dispose();
  }
}
