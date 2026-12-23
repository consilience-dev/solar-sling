import {
  AdditiveBlending,
  DoubleSide,
  GLSL3,
  Group,
  Mesh,
  type PerspectiveCamera,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import { momentum } from '@/sim';
import type { RenderContext } from '../core/types';
import knotFrag from './glsl/knot.frag.glsl?raw';
import knotVert from './glsl/knot.vert.glsl?raw';
import lineFrag from './glsl/sling-line.frag.glsl?raw';
import lineVert from './glsl/sling-line.vert.glsl?raw';
import type { FlightPose } from './pose';

/**
 * The sling: the ship throws its elastic field out to a point, where it grips the gas in a knot, and swings round it on
 * a line.
 */
const TUNING = {
  knot: {
    /** Half its width, cu, how soon it is there and how long it stays after the line is let go, s. */
    size: 11,
    opens: 0.12,
    fades: 4,
    /** Its light on the line, and once it is let go. */
    held: 1,
    left: 0.55,
    /** So many can be seen at once: the oldest gives way. */
    most: 4,
  },
  /** Half its width on a picture 1080 high, px, and its light. `slack` is the light without a pull. */
  line: { px: 3, gain: 1.7, slack: 0.22, steps: 48 },
  /** Below this speed there is no turn to foretell, cu/s. */
  slowest: 5,
};

interface Knot {
  mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  light: { value: number };
  age: { value: number };
  /** What is left after the line was let go, 1 to 0. Below 0 it is free. */
  left: number;
}

/** The turn that the ship makes round the anchor: from the anchor to it, and as long as that, its way on. False without one. */
export function turnRound(
  anchor: Vector3,
  { position, velocity }: Pick<FlightPose, 'position' | 'velocity'>,
  out: Vector3,
  along: Vector3,
): boolean {
  out.copy(position).sub(anchor);
  along.copy(velocity).addScaledVector(out, -velocity.dot(out) / Math.max(out.lengthSq(), 1e-9));
  if (out.lengthSq() < 1 || along.length() < TUNING.slowest) return false;
  along.setLength(out.length());
  return true;
}

type Slung = Readonly<Pick<momentum.FlightState, 'sling' | 'gas'>> & {
  tuning?: Pick<momentum.FlightTuning, 'slingPull' | 'slingReach' | 'slingParts'>;
};

export class Sling {
  readonly object = new Group();
  private readonly knots: Knot[] = [];
  private held: Knot | null = null;
  private readonly plane = new PlaneGeometry(1, 1);
  private readonly strip = new PlaneGeometry(1, 1, TUNING.line.steps, 1);
  private readonly line: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly anchor = { value: new Vector3() };
  private readonly ship = { value: new Vector3() };
  /** How far the line has paid out, 0 to 1, where it parts. */
  private readonly paid = { value: 0 };
  private readonly picture = { value: new Vector2(1, 1) };
  private readonly pull = { value: 0 };

  constructor(ctx: RenderContext) {
    const { uTime } = ctx.shared;
    const base = {
      glslVersion: GLSL3,
      ...{ transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide },
    };
    const add = (mesh: Mesh<PlaneGeometry, ShaderMaterial>, name: string) => {
      mesh.name = name;
      mesh.frustumCulled = false;
      mesh.renderOrder = 56;
      mesh.visible = false;
      this.object.add(mesh);
      return mesh;
    };
    for (let i = 0; i < TUNING.knot.most; i++) {
      const [light, age] = [{ value: 0 }, { value: 0 }];
      const material = new ShaderMaterial({
        ...base,
        vertexShader: knotVert,
        fragmentShader: ctx.glsl(knotFrag),
        uniforms: { uTime, uLight: light, uAge: age, uSize: { value: TUNING.knot.size } },
      });
      this.knots.push({
        mesh: add(new Mesh(this.plane, material), 'sling-knot'),
        light,
        age,
        left: -1,
      });
    }
    const { px, gain } = TUNING.line;
    this.line = add(
      new Mesh(
        this.strip,
        new ShaderMaterial({
          ...{ ...base, vertexShader: lineVert, fragmentShader: ctx.glsl(lineFrag) },
          uniforms: {
            ...{ uTime, uAnchor: this.anchor, uShip: this.ship, uPicture: this.picture },
            ...{ uPull: this.pull, uPaid: this.paid, uPx: { value: px }, uGain: { value: gain } },
          },
        }),
      ),
      'sling-line',
    );
  }

  /**
   * `sling` is the anchor while the line holds, and nothing before and after. The flight that the model hands over
   * brings the tuning that it flies by.
   */
  update(
    pose: FlightPose,
    { sling, gas, tuning = momentum.FLIGHT_TUNING }: Slung,
    camera: PerspectiveCamera,
    dt: number,
  ): void {
    const { knot, line } = TUNING;
    if (sling && !this.held) this.held = this.take();
    if (!sling && this.held) this.held = null;
    for (const k of this.knots) {
      if (k.left < 0) continue;
      k.age.value += dt;
      if (k === this.held) {
        k.mesh.position.set(sling!.x, sling!.y, -sling!.z);
        k.light.value = knot.held * Math.min(1, k.age.value / knot.opens);
      } else {
        // It is a knot in the gas, so it goes where the gas goes.
        k.mesh.position.x += gas[0] * dt;
        k.mesh.position.y += gas[1] * dt;
        k.mesh.position.z -= gas[2] * dt;
        k.left -= dt / knot.fades;
        k.light.value = knot.left * Math.max(0, k.left) ** 1.5;
      }
      k.mesh.visible = k.left > 0;
    }
    this.line.visible = sling !== null;
    if (!sling) return;
    this.anchor.value.set(sling.x, sling.y, -sling.z);
    this.ship.value.copy(pose.position);
    this.picture.value.set(1 / (540 * camera.aspect), 1 / 540);
    const { slingPull, slingReach, slingParts } = tuning;
    this.pull.value = line.slack + (1 - line.slack) * Math.min(1, sling.pull / slingPull);
    this.paid.value = Math.max(0, sling.length / slingReach - 1) / (slingParts - 1);
  }

  /** Another moment of the flight: nothing is left of the knots. */
  clear(): void {
    this.held = null;
    for (const k of this.knots) {
      k.left = -1;
      k.mesh.visible = false;
    }
  }

  private take(): Knot {
    const free =
      this.knots.find((k) => k.left < 0) ?? this.knots.reduce((a, b) => (b.left < a.left ? b : a));
    free.left = 1;
    free.age.value = 0;
    return free;
  }

  dispose(): void {
    this.object.removeFromParent();
    for (const mesh of [...this.knots.map((k) => k.mesh), this.line]) mesh.material.dispose();
    this.plane.dispose();
    this.strip.dispose();
  }
}
