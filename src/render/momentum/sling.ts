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
import type { momentum } from '@/sim';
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
  /** Half their width on a picture 1080 high, px, and their light. `slack` is the light without a pull. */
  line: { px: 2.6, gain: 1.5, slack: 0.35, steps: 48 },
  arc: { px: 3, gain: 1.3, turn: Math.PI / 2 },
  /** The strongest pull, cu/s². The model's limit. */
  pull: 1000,
  /** Below this speed there is no turn to foretell, cu/s. */
  slowest: 5,
};

/** An anchor in the axes of the leg, and what the line pulls with, cu/s². */
export interface SlingState {
  x: number;
  y: number;
  z: number;
  pull: number;
}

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

export class Sling {
  readonly object = new Group();
  private readonly knots: Knot[] = [];
  private held: Knot | null = null;
  private readonly plane = new PlaneGeometry(1, 1);
  private readonly strip = new PlaneGeometry(1, 1, TUNING.line.steps, 1);
  private readonly line: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly arc: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly anchor = { value: new Vector3() };
  private readonly ship = { value: new Vector3() };
  private readonly along = { value: new Vector3() };
  private readonly picture = { value: new Vector2(1, 1) };
  private readonly pull = { value: 0 };
  private readonly out = new Vector3();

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
    const drawn = (name: string, { px, gain }: { px: number; gain: number }, defines: object) =>
      add(
        new Mesh(
          this.strip,
          new ShaderMaterial({
            ...base,
            vertexShader: lineVert,
            fragmentShader: lineFrag,
            uniforms: {
              ...{ uTime, uAnchor: this.anchor, uShip: this.ship, uAlong: this.along },
              ...{ uPicture: this.picture, uPull: this.pull },
              ...{ uPx: { value: px }, uGain: { value: gain } },
            },
            defines: { TURN: TUNING.arc.turn.toFixed(5), ...defines },
          }),
        ),
        name,
      );
    this.line = drawn('sling-line', TUNING.line, {});
    this.arc = drawn('sling-arc', TUNING.arc, { ARC: '' });
  }

  /** `sling` is the anchor while the line holds, and nothing before and after. */
  update(
    pose: FlightPose,
    sling: Readonly<SlingState> | null,
    gas: Readonly<momentum.Dir>,
    camera: PerspectiveCamera,
    dt: number,
  ): void {
    const { knot, line, pull } = TUNING;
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
    this.arc.visible = false;
    if (!sling) return;
    this.anchor.value.set(sling.x, sling.y, -sling.z);
    this.ship.value.copy(pose.position);
    this.picture.value.set(1 / (540 * camera.aspect), 1 / 540);
    this.pull.value = line.slack + (1 - line.slack) * Math.min(1, sling.pull / pull);
    this.arc.visible = turnRound(this.anchor.value, pose, this.out, this.along.value);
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
    for (const mesh of [...this.knots.map((k) => k.mesh), this.line, this.arc])
      mesh.material.dispose();
    this.plane.dispose();
    this.strip.dispose();
  }
}
