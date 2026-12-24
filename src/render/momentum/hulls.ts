import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  GLSL3,
  Mesh,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { momentum } from '@/sim';
import type { RenderContext } from '../core/types';
import hullFrag from './glsl/hull.frag.glsl?raw';
import hullVert from './glsl/hull.vert.glsl?raw';
import { Scars } from './scars';

type FlightSurface = momentum.FlightSurface;

/**
 * Pieces of hull to land on. The model stops a ship 2 cu from the face on either side, so the plate is thinner than
 * that, and only the frame round it, which no ship lands on, is thick.
 */
const TUNING = {
  /** Half the thickness of the plate, cu. */
  plate: 0.9,
  /** The frame outside the edges: how wide, and half its thickness, cu. */
  frame: { wide: 6, half: 3 },
  /** Length of one straight piece of a curved face, cu. */
  step: 12,
  shader: {
    /** Plating along and across, cu. */
    panel: [60, 40] as const,
    /** A lit bar across the hull every so many cu. */
    bar: 120,
    /** Lamps along the frame, cu apart. */
    lamp: 30,
    /** The spot below the ship shows from this height on, and fully from this one, cu. */
    spot: [220, 60] as const,
    /** Plates between the camera and the ship open up, this far round the line of sight, cu. */
    window: [9, 20] as const,
  },
};

/** A place on a hull in leg axes: along it, across it and over its face, cu. The inverse of `spotOn`. */
export function placeOn(
  { x, y, z, normal: n, along: a, bend }: FlightSurface,
  far: number,
  beside: number,
  height: number,
): { at: momentum.FlightPickup; out: momentum.Dir } {
  const across = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]];
  let ahead = far;
  let up = height;
  let [c, s] = [1, 0];
  if (bend) {
    const turn = far / bend;
    [c, s] = [Math.cos(turn), Math.sin(turn)];
    ahead = (bend + height) * s;
    up = (bend + height) * c - bend;
  }
  const on = (i: 0 | 1 | 2) => n[i] * up + a[i] * ahead + across[i]! * beside;
  return {
    at: { x: x + on(0), y: y + on(1), z: z + on(2) },
    out: [n[0] * c + a[0] * s, n[1] * c + a[1] * s, n[2] * c + a[2] * s],
  };
}

/** Everything of one hull: two faces and a frame. `aPlace` is along, across, half length, half width. */
class Builder {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly place: number[] = [];
  /** 0 on the plate, 1 on the frame. */
  readonly frame: number[] = [];

  add(surface: FlightSurface): void {
    const { plate, frame, step } = TUNING;
    const { length, width } = surface;
    const [l, w] = [length / 2, width / 2];
    const steps = surface.bend ? Math.ceil(length / step) : 1;
    const { wide, half } = frame;
    for (let i = 0; i < steps; i++) {
      const from = -l + (length * i) / steps;
      const to = -l + (length * (i + 1)) / steps;
      for (const side of [1, -1]) {
        this.quad(surface, [from, to], [-w, w], [side * plate, side * plate], [0, 0, side], 0);
        const [a, b] = [side * w, side * (w + wide)];
        for (const h of [1, -1])
          this.quad(surface, [from, to], [a, b], [h * half, h * half], [0, 0, h], 1);
        for (const [at, out] of [
          [a, -side],
          [b, side],
        ] as const)
          this.quad(surface, [from, to], [at, at], [-half, half], [0, out, 0], 1);
      }
    }
    for (const side of [1, -1]) {
      const [a, b] = [side * l, side * (l + wide)];
      const all: [number, number] = [-w - wide, w + wide];
      for (const h of [1, -1]) this.quad(surface, [a, b], all, [h * half, h * half], [0, 0, h], 1);
      for (const [at, out] of [
        [a, -side],
        [b, side],
      ] as const)
        this.quad(surface, [at, at], all, [-half, half], [out, 0, 0], 1);
      for (const end of [1, -1])
        this.quad(surface, [a, b], [end * all[1], end * all[1]], [-half, half], [0, end, 0], 1);
    }
  }

  /** A four-sided piece between two values of each: along, across, over. `out` is its normal in the same axes. */
  private quad(
    surface: FlightSurface,
    far: readonly [number, number],
    beside: readonly [number, number],
    height: readonly [number, number],
    [ahead, across, up]: readonly [number, number, number],
    frame: number,
  ): void {
    const level = height[0] === height[1];
    const corner = (i: 0 | 1, j: 0 | 1) => {
      // Where the height changes it does so with whichever of the two others stands still.
      const u = far[i];
      const v = far[0] === far[1] ? beside[j] : beside[level ? j : 0];
      const h = level ? height[0] : far[0] === far[1] ? height[i] : height[j];
      const { at, out } = placeOn(surface, u, v, h);
      this.position.push(at.x, at.y, -at.z);
      const { normal: n, along: a } = surface;
      const side = [
        n[1] * a[2] - n[2] * a[1],
        n[2] * a[0] - n[0] * a[2],
        n[0] * a[1] - n[1] * a[0],
      ];
      const front = [
        side[1]! * out[2] - side[2]! * out[1],
        side[2]! * out[0] - side[0]! * out[2],
        side[0]! * out[1] - side[1]! * out[0],
      ];
      const [x, y, z] = [0, 1, 2].map((k) => front[k]! * ahead + side[k]! * across + out[k]! * up);
      this.normal.push(x!, y!, -z!);
      this.place.push(u, v, surface.length / 2, surface.width / 2);
      this.frame.push(frame);
    };
    for (const [i, j] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 0],
      [1, 1],
      [0, 1],
    ] as const)
      corner(i, j);
  }
}

export class Hulls {
  readonly object: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly ship = new Vector3();
  private readonly press = { value: 0 };

  constructor(ctx: RenderContext, leg: momentum.FlightLeg, scars = new Scars()) {
    const build = new Builder();
    for (const surface of leg.surfaces ?? []) build.add(surface);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(build.position, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(build.normal, 3));
    geometry.setAttribute('aPlace', new Float32BufferAttribute(build.place, 4));
    geometry.setAttribute('aFrame', new Float32BufferAttribute(build.frame, 1));
    const float = (x: number) => x.toFixed(4);
    const pair = (p: readonly number[]) => `vec2(${p.map(float).join(', ')})`;
    const { panel, bar, lamp, spot, window } = TUNING.shader;
    this.object = new Mesh(
      geometry,
      new ShaderMaterial({
        name: 'hulls',
        glslVersion: GLSL3,
        vertexShader: hullVert,
        fragmentShader: ctx.glsl(hullFrag),
        uniforms: {
          uTime: ctx.shared.uTime,
          uShip: { value: this.ship },
          uPress: this.press,
          ...scars.uniforms,
        },
        defines: {
          ...scars.defines,
          ...{ PANEL: pair(panel), SPOT: pair(spot), WINDOW: pair(window) },
          ...{ BAR: float(bar), LAMP: float(lamp) },
        },
        side: DoubleSide,
      }),
    );
    this.object.name = 'hulls';
    this.object.frustumCulled = false;
    this.object.visible = build.position.length > 0;
  }

  /** `press` is how far the ship's field is pressed in, 0 to 1. */
  update(ship: Vector3, press: number): void {
    this.ship.copy(ship);
    this.press.value = press;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
