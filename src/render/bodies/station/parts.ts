import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Euler,
  LatheGeometry,
  Matrix4,
  Quaternion,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** First component of `aData`, matched by `glsl/station.frag.glsl`. */
export const Mat = {
  Paint: 0,
  Chrome: 1,
  Window: 2,
  Neon: 3,
  Bulb: 4,
  Checker: 5,
  Mat: 6,
  Stripes: 7,
  Lamp: 8,
  Board: 9,
  Fringe: 10,
  Panels: 11,
  Glass: 12,
} as const;

/** How a part moves. Second component of `aData`, matched by `glsl/rig.glsl`. */
export const Rig = {
  /** Turns with the body of the station. */
  Body: 0,
  /** Turns with the ring or the canopy. */
  Ring: 1,
  /** Turns quickly about the vertical line through `rotorAt`. */
  Rotor: 2,
  /** Stands upright on `signAt` and always faces the Transit camera. */
  Sign: 3,
  /** A rotor carried by the sign. */
  SignRotor: 4,
} as const;

export type P2 = readonly [number, number];
export type P3 = readonly [number, number, number];

export interface Look {
  mat: number;
  rig?: number;
  color?: string;
  /** Warm window light falling on the part, 0..1. */
  spill?: number;
  /** Per-part offset for blinking, chasing and flicker. */
  phase?: number;
  /** Multiplies the texture coordinates: panes, checks or stripes around the part. */
  repeat?: P2;
  /** `only`: a simple silhouette that casts the ink outline and is not drawn itself. */
  outline?: boolean | 'only';
}
export interface Placement {
  at?: P3;
  /** Euler angles, XYZ order. */
  turn?: P3;
  scale?: number | P3;
}

const matrixOf = ({ at = [0, 0, 0], turn = [0, 0, 0], scale = 1 }: Placement) =>
  new Matrix4().compose(
    new Vector3(...at),
    new Quaternion().setFromEuler(new Euler(...turn)),
    typeof scale === 'number' ? new Vector3(scale, scale, scale) : new Vector3(...scale),
  );

const UP = new Vector3(0, 1, 0);

/** Collects small solids and merges them into one geometry with one material. */
export class Parts {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly uv: number[] = [];
  private readonly color: number[] = [];
  private readonly data: number[] = [];
  private readonly index: number[] = [];
  private readonly shell: { position: number[]; rig: number[]; index: number[] } = {
    position: [],
    rig: [],
    index: [],
  };

  add(geometry: BufferGeometry, look: Look, place: Placement = {}): this {
    geometry.applyMatrix4(matrixOf(place));
    const base = this.position.length / 3;
    const p = geometry.getAttribute('position');
    const n = geometry.getAttribute('normal');
    const uv = geometry.getAttribute('uv');
    const [ru, rv] = look.repeat ?? [1, 1];
    const c = new Color(look.color ?? '#ffffff');
    const rig = look.rig ?? Rig.Body;
    const drawn = look.outline !== 'only';
    for (let i = 0; drawn && i < p.count; i++) {
      this.position.push(p.getX(i), p.getY(i), p.getZ(i));
      this.normal.push(n.getX(i), n.getY(i), n.getZ(i));
      this.uv.push(uv.getX(i) * ru, uv.getY(i) * rv);
      this.color.push(c.r, c.g, c.b);
      this.data.push(look.mat, rig, look.spill ?? 0, look.phase ?? 0);
    }
    const count = geometry.index?.count ?? p.count;
    for (let i = 0; drawn && i < count; i++) this.index.push(base + (geometry.index?.getX(i) ?? i));
    if (look.outline) {
      geometry.deleteAttribute('uv');
      geometry.deleteAttribute('normal');
      const welded = mergeVertices(geometry);
      const start = this.shell.position.length / 3;
      const w = welded.getAttribute('position');
      for (let i = 0; i < w.count; i++) {
        this.shell.position.push(w.getX(i), w.getY(i), w.getZ(i));
        this.shell.rig.push(rig);
      }
      for (let i = 0; i < welded.index!.count; i++) {
        this.shell.index.push(start + welded.index!.getX(i));
      }
    }
    return this;
  }

  /** Surface of revolution about +Y. Points run bottom to top for an outside wall, top to bottom for an inside one. */
  lathe(points: readonly P2[], segments: number, look: Look, place?: Placement, arc?: P2): this {
    const [start, length] = arc ?? [0, Math.PI * 2];
    const profile = points.map(([r, y]) => new Vector2(r, y));
    return this.add(new LatheGeometry(profile, segments, start, length), look, place);
  }

  ball(at: P3, radius: number, look: Look, detail = 8): this {
    return this.add(new SphereGeometry(radius, detail, Math.ceil(detail / 2) + 1), look, { at });
  }

  /** Straight round bar between two points. */
  bar(from: P3, to: P3, radius: number, look: Look, sides = 8, endRadius = radius): this {
    const a = new Vector3(...from);
    const b = new Vector3(...to);
    const axis = b.clone().sub(a);
    const geometry = new CylinderGeometry(endRadius, radius, axis.length(), sides, 1, true);
    geometry.applyQuaternion(new Quaternion().setFromUnitVectors(UP, axis.clone().normalize()));
    const middle = a.add(b).multiplyScalar(0.5);
    return this.add(geometry, look, { at: [middle.x, middle.y, middle.z] });
  }

  /** Bent glass tube through flat points, with round joints. */
  tube(points: readonly P2[], z: number, radius: number, look: Look, closed: boolean): this {
    const n = points.length;
    for (let i = 0; i < n; i++) {
      const [x, y] = points[i]!;
      this.ball([x, y, z], radius, look, 6);
      if (i === n - 1 && !closed) break;
      const [x2, y2] = points[(i + 1) % n]!;
      this.bar([x, y, z], [x2, y2, z], radius, look, 7);
    }
    return this;
  }

  /** Adds everything from another set, scaled and moved. */
  append(other: Parts, scale: number, [x, y, z]: P3): this {
    const base = this.position.length / 3;
    const start = this.shell.position.length / 3;
    const move = (from: number[], to: number[]) => {
      for (let i = 0; i < from.length; i += 3) {
        to.push(from[i]! * scale + x, from[i + 1]! * scale + y, from[i + 2]! * scale + z);
      }
    };
    move(other.position, this.position);
    move(other.shell.position, this.shell.position);
    for (const key of ['normal', 'uv', 'color', 'data'] as const) {
      for (const v of other[key]) this[key].push(v);
    }
    for (const rig of other.shell.rig) this.shell.rig.push(rig);
    for (const i of other.index) this.index.push(base + i);
    for (const i of other.shell.index) this.shell.index.push(start + i);
    return this;
  }

  build(): { surface: BufferGeometry; outline: BufferGeometry } {
    const attribute = (values: number[], size: number) =>
      new BufferAttribute(new Float32Array(values), size);
    const surface = new BufferGeometry();
    surface.setAttribute('position', attribute(this.position, 3));
    surface.setAttribute('normal', attribute(this.normal, 3));
    surface.setAttribute('uv', attribute(this.uv, 2));
    surface.setAttribute('aColor', attribute(this.color, 3));
    surface.setAttribute('aData', attribute(this.data, 4));
    surface.setIndex(this.index);
    const outline = new BufferGeometry();
    outline.setAttribute('position', attribute(this.shell.position, 3));
    outline.setAttribute(
      'aData',
      attribute(
        this.shell.rig.flatMap((rig) => [0, rig, 0, 0]),
        4,
      ),
    );
    outline.setIndex(this.shell.index);
    outline.computeVertexNormals();
    return { surface, outline };
  }
}
