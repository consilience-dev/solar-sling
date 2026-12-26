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
import patchFrag from './glsl/fling-patch.frag.glsl?raw';
import patchVert from './glsl/fling-patch.vert.glsl?raw';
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
  /**
   * With `slingFling` the knot is brighter, so many times, and leaves a patch of gas that it has slowed: half as long along the
   * stream and half as wide as this, cu. It glows in full once it is slowed by `full`, cu/s, in gas that goes faster than `least`.
   */
  patch: { half: [170, 80], full: 40, least: 30, knot: 1.8 },
  /** Half its width on a picture 1080 high, px, and its light. `slack` is the light without a pull. */
  line: { px: 3, gain: 1.7, slack: 0.22, steps: 96 },
  /** While it pays out it is this much thicker, and it takes this long to look as before, s. */
  pays: { thicker: 1.5, calms: 0.15 },
  /**
   * As it parts it is `wider` times as wide and nearly white for `fresh` seconds, and amber again `cools` later. How
   * long the two ends fall away for after that, and the flashes, s. It gives this share of its length from
   * the ship, so that the pilot has the break in the picture, and the flash there is this share of the knot's.
   */
  parts: { fresh: 0.1, cools: 0.06, wider: 2, falls: 0.5, flash: 0.22, at: 0.04, size: 0.22 },
  /** Below this speed there is no turn to foretell, cu/s. */
  slowest: 5,
};

interface Knot {
  mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  light: { value: number };
  age: { value: number };
  /** The flash as its line parts, 1 to 0. */
  snap: { value: number };
  patch: Mesh<PlaneGeometry, ShaderMaterial>;
  glow: { value: number };
  stream: { value: Vector3 };
  /** With `slingFling`: how the gas moves that it holds, cu/s, as the picture has it. Else it goes as the gas at the ship. */
  way: Vector3 | null;
  /** How much it has slowed that gas, 0 to 1. */
  slowed: number;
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
  tuning?: Pick<momentum.FlightTuning, 'slingPull' | 'slingReach' | 'slingParts' | 'slingFling'>;
};

export class Sling {
  readonly object = new Group();
  private readonly knots: Knot[] = [];
  private held: Knot | null = null;
  private readonly plane = new PlaneGeometry(1, 1);
  private readonly strip = new PlaneGeometry(1, 1, TUNING.line.steps, 1);
  private readonly line: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly flash: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly snap = { value: 0 };
  private readonly anchor = { value: new Vector3() };
  private readonly ship = { value: new Vector3() };
  /** How far the line has paid out, 0 to 1, where it parts. */
  private readonly paid = { value: 0 };
  private readonly picture = { value: new Vector2(1, 1) };
  private readonly pull = { value: 0 };
  /** 1 while it pays out, and soon 0 after. */
  private readonly slips = { value: 0 };
  private readonly px = { value: TUNING.line.px };
  /** How far the ends of a parted line have fallen away, 0 to 1. */
  private readonly fallen = { value: 0 };
  /** 1 for the moment that it parts in, then 0. */
  private readonly fresh = { value: 0 };
  /** Since it parted, s. */
  private since = 0;
  /** The knot that the parted line hung on. */
  private lost: Knot | null = null;
  private length = 0;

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
      const [light, age, snap] = [{ value: 0 }, { value: 0 }, { value: 0 }];
      const material = new ShaderMaterial({
        ...base,
        vertexShader: knotVert,
        fragmentShader: ctx.glsl(knotFrag),
        uniforms: {
          ...{ uTime, uLight: light, uAge: age, uSnap: snap },
          uSize: { value: TUNING.knot.size },
        },
      });
      const [glow, stream] = [{ value: 0 }, { value: new Vector3(0, 0, 1) }];
      const patch = new ShaderMaterial({
        ...base,
        vertexShader: patchVert,
        fragmentShader: ctx.glsl(patchFrag),
        uniforms: {
          ...{ uAge: age, uLight: glow, uStream: stream },
          uHalf: { value: new Vector2(...TUNING.patch.half) },
        },
      });
      this.knots.push({
        ...{ patch: add(new Mesh(this.plane, patch), 'sling-patch'), glow, stream },
        ...{ way: null, slowed: 0 },
        mesh: add(new Mesh(this.plane, material), 'sling-knot'),
        light,
        age,
        snap,
        left: -1,
      });
    }
    const flash = new ShaderMaterial({
      ...{ ...base, vertexShader: knotVert, fragmentShader: ctx.glsl(knotFrag) },
      uniforms: {
        ...{ uTime, uLight: { value: 0 }, uAge: { value: 0 }, uSnap: this.snap },
        uSize: { value: TUNING.knot.size * TUNING.parts.size },
      },
    });
    this.flash = add(new Mesh(this.plane, flash), 'sling-flash');
    const { gain } = TUNING.line;
    this.line = add(
      new Mesh(
        this.strip,
        new ShaderMaterial({
          ...{ ...base, vertexShader: lineVert, fragmentShader: ctx.glsl(lineFrag) },
          uniforms: {
            ...{ uTime, uAnchor: this.anchor, uShip: this.ship, uPicture: this.picture },
            ...{ uPull: this.pull, uPaid: this.paid, uSlips: this.slips, uFallen: this.fallen },
            uFresh: this.fresh,
            ...{ uPx: this.px, uGain: { value: gain }, uBreak: { value: TUNING.parts.at } },
          },
        }),
      ),
      'sling-line',
    );
  }

  /** Its line is drawn so many times as wide. */
  bold = 1;

  /** The line gives way under the pull, which takes speed off the ship. */
  get isPaying(): boolean {
    return this.slips.value > 0.5;
  }

  /** The line has parted. Call it before the update that no longer has an anchor. */
  parted(): void {
    if (!this.held) return;
    this.lost = this.held;
    this.lost.snap.value = this.snap.value = 1;
    this.since = 0;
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
    const { knot, line, pays, parts, patch } = TUNING;
    const { slingPull, slingReach, slingParts, slingFling } = tuning;
    if (sling && !this.held) {
      this.held = this.take();
      this.lost = null;
      this.length = sling.thrown ?? slingReach;
    }
    if (!sling && this.held) this.held = null;
    for (const k of this.knots) {
      if (k.left < 0) continue;
      k.age.value += dt;
      k.snap.value = Math.max(0, k.snap.value - dt / parts.flash);
      if (k === this.held) {
        k.mesh.position.set(sling!.x, sling!.y, -sling!.z);
        const opens = Math.min(1, k.age.value / knot.opens);
        k.light.value = knot.held * (slingFling ? patch.knot : 1) * opens;
        if (slingFling) {
          const { gas: g, slip } = sling!;
          k.way ??= new Vector3();
          k.way.set(g[0] + slip[0], g[1] + slip[1], -(g[2] + slip[2]));
          k.slowed = Math.hypot(...g) < patch.least ? 0 : Math.hypot(...slip) / patch.full;
          if (k.slowed > 0) k.stream.value.set(g[0], g[1], -g[2]).normalize();
          k.glow.value = Math.min(1, k.slowed);
        }
      } else {
        // It is a knot in the gas, so it goes where the gas goes.
        if (k.way) k.mesh.position.addScaledVector(k.way, dt);
        else {
          k.mesh.position.x += gas[0] * dt;
          k.mesh.position.y += gas[1] * dt;
          k.mesh.position.z -= gas[2] * dt;
        }
        k.left -= dt / knot.fades;
        k.light.value = knot.left * Math.max(0, k.left) ** 1.5;
        k.glow.value = Math.min(1, k.slowed) * Math.max(0, k.left);
      }
      k.mesh.visible = k.left > 0;
      k.patch.position.copy(k.mesh.position);
      k.patch.visible = k.mesh.visible && k.glow.value > 0.01;
    }
    this.slips.value = Math.max(0, this.slips.value - dt / pays.calms);
    this.ship.value.copy(pose.position);
    this.picture.value.set(1 / (540 * camera.aspect), 1 / 540);
    if (this.lost) {
      this.fresh.value = Math.min(1, Math.max(0, 1 - (this.since - parts.fresh) / parts.cools));
      // Whole and still for a moment, so that the eye finds it, but parted from the first.
      this.fallen.value = Math.max(1e-3, (this.since - parts.fresh) / parts.falls);
      this.px.value = line.px * pays.thicker * (1 + (parts.wider - 1) * this.fresh.value);
      this.since += dt;
      if (this.fallen.value >= 1) this.lost = null;
    }
    this.line.visible = sling !== null || this.lost !== null;
    if (this.lost) this.anchor.value.copy(this.lost.mesh.position);
    this.snap.value = Math.max(0, this.snap.value - dt / parts.flash);
    this.flash.visible = this.lost !== null && this.snap.value > 0;
    this.flash.position.lerpVectors(this.ship.value, this.anchor.value, parts.at);
    if (!sling) return;
    this.fallen.value = 0;
    if (sling.length > this.length) this.slips.value = 1;
    this.length = sling.length;
    this.px.value = this.bold * line.px * (1 + (pays.thicker - 1) * this.slips.value);
    this.anchor.value.set(sling.x, sling.y, -sling.z);
    this.pull.value = line.slack + (1 - line.slack) * Math.min(1, sling.pull / slingPull);
    this.paid.value =
      Math.max(0, sling.length / (sling.thrown ?? slingReach) - 1) / (slingParts - 1);
  }

  /** Another moment of the flight: nothing is left of the knots. */
  clear(): void {
    this.held = this.lost = null;
    this.slips.value = 0;
    this.line.visible = this.flash.visible = false;
    for (const k of this.knots) {
      k.left = -1;
      k.mesh.visible = k.patch.visible = false;
    }
  }

  private take(): Knot {
    const free =
      this.knots.find((k) => k.left < 0) ?? this.knots.reduce((a, b) => (b.left < a.left ? b : a));
    free.left = 1;
    free.way = null;
    free.slowed = free.glow.value = 0;
    free.age.value = free.snap.value = 0;
    return free;
  }

  dispose(): void {
    this.object.removeFromParent();
    for (const mesh of [...this.knots.flatMap((k) => [k.mesh, k.patch]), this.line, this.flash])
      mesh.material.dispose();
    this.plane.dispose();
    this.strip.dispose();
  }
}
