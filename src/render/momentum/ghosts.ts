import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Float32BufferAttribute,
  FrontSide,
  GLSL3,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  type PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { ghosts } from '@/sim';
import type { RenderContext } from '../core/types';
import { buildDomeGeometry, buildHullGeometry } from '../ship/geometry';
import ghostFrag from './glsl/ghost.frag.glsl?raw';
import ghostVert from './glsl/ghost.vert.glsl?raw';
import markFrag from './glsl/ghost-mark.frag.glsl?raw';
import markVert from './glsl/ghost-mark.vert.glsl?raw';
import ribbonFrag from './glsl/ribbon.frag.glsl?raw';
import ribbonVert from './glsl/ribbon.vert.glsl?raw';
import { BOOST } from './hud';
import { Labels } from './labels';
import { attitudeOf } from './pose';
import { trimGeometry } from './trim';

const TUNING = {
  most: 4,
  /** As the pilot's own saucer is drawn. */
  scale: 2.9,
  /**
   * Far away it is drawn larger, up to `grow` times, so that it stays this share of its distance across and its
   * attitude can still be read. It must never look nearer than something it is behind, so no more than that.
   */
  least: 0.026,
  grow: 2.5,
  /** Nearer than `from` cu to the pilot's ship a ghost starts to fade, and at `gone` nothing is left of it. */
  near: { from: 60, gone: 22 },
  /** The same round the ship on screen, as multiples of the ship's own size there. */
  disc: { from: 2.3, gone: 1.5, ship: 2.9 },
  trail: {
    /** Seconds. Longer than the pilot's own, because a ghost's line is the lesson. */
    life: 4,
    every: 1 / 30,
    capacity: 122,
    coast: { gain: 0.55, width: 0.5 },
    thrust: { gain: 1.5, width: 0.9 },
    kick: { gain: 2.2, width: 1.1, seconds: 0.35 },
    /** It fades this close to the camera, cu. */
    eye: { from: 6, to: 20 },
    /** Never thinner than this share of its distance, or it breaks into dots far away. */
    leastWidth: 0.0026,
  },
  /** A soft light on the ship, never smaller than this share of its distance, so that it is found far away. */
  halo: { size: 8, least: 0.045, gain: 0.5 },
  marks: 96,
  /** How far ahead of its last place a ghost may be before it counts as moved, cu, and cu/s. */
  jump: { slack: 30, speed: 900 },
  /** What the marks of a move look like: seconds, sizes in cu from first to last, brightness. */
  kick: { seconds: 0.4, from: 3, to: 20, gain: 1.8, thin: 0.78 },
  dodge: { seconds: 0.25, from: 4, to: 13, gain: 2.4, thin: 0 },
  /** The jet of a dodge leaves on the side away from its kick. */
  jet: { seconds: 0.6, puffs: 12, speed: [15, 130], from: 3.2, to: 5.5, gain: 3 },
  /** It closes on the ship for as long as the stall lasts. */
  stall: { seconds: 0.65, from: 24, to: 4, gain: 1.9, thin: 0.86 },
  skim: { seconds: 0.4, from: 9, to: 1, gain: 2.4, thin: 0 },
  hit: { seconds: 0.3, from: 5, to: 14, gain: 1.6, thin: 0 },
  ring: { seconds: 0.7, from: 12, to: 42, gain: 1.1, thin: 0.86 },
  /** The word beside a ghost stays this long. */
  word: { seconds: 1, below: 5 },
  name: { alpha: 0.85, scale: 0.95 },
};

/** White, lilac, pink, pale gold, and apricot for a player: clear of the pilot's blue, the rocks' red and the rings' green. */
export const GHOST_COLORS: Readonly<Record<ghosts.Rung, string>> = {
  player: '#ffab7a',
  cadet: '#dfe8ff',
  pilot: '#b592ff',
  ace: '#ff86c8',
  legend: '#ffeeb0',
};

/** One ghost as it is now. Its pose may come from a recording or from somebody who is flying at this moment. */
export interface GhostShip {
  pose: Readonly<ghosts.GhostPose>;
  /** What it did since the last frame. */
  events: readonly ghosts.GhostEvent[];
  /** As in CSS. */
  color: string;
  /** Drawn on a canvas as plain text. */
  label: string;
}

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (from: number, to: number, x: number): number => {
  const f = clamp01((x - from) / (to - from));
  return f * f * (3 - 2 * f);
};

/** Keeps every part of a ghost off the pilot's ship, both in space and on screen. */
export class ClearSpace {
  private readonly ship = new Vector3();
  private readonly eye = new Vector3();
  private readonly toShip = new Vector3();
  private readonly to = new Vector3();
  private far = 1;

  set(ship: Vector3, eye: Vector3): void {
    this.ship.copy(ship);
    this.eye.copy(eye);
    this.toShip.copy(ship).sub(eye);
    this.far = Math.max(1, this.toShip.length());
    this.toShip.divideScalar(this.far);
  }

  /** 0 where nothing of a ghost may be drawn, 1 where all of it may. */
  at(p: Vector3): number {
    const { near, disc } = TUNING;
    const apart = smooth(near.gone, near.from, p.distanceTo(this.ship));
    if (apart === 0) return 0;
    this.to.copy(p).sub(this.eye).normalize();
    const angle = Math.acos(Math.min(1, Math.max(-1, this.to.dot(this.toShip))));
    const own = Math.atan(disc.ship / this.far);
    return apart * smooth(disc.gone * own, disc.from * own, angle);
  }
}

/** The words that a move is shown with, or none. A dodge names its side as the pilot sat in the ship. */
export function moveWord(
  { name, way }: Readonly<ghosts.GhostEvent>,
  { up, right }: Readonly<ghosts.GhostPose>,
): string {
  if (name === 'stall') return 'STALL';
  if (name === 'kick') return 'KICK';
  if (name === 'skim') return 'SKIM';
  if (name === 'glide') return 'GLIDE';
  if (name === 'bounce') return 'BOUNCE';
  if (name !== 'dodge') return '';
  const above = way[0] * up[0] + way[1] * up[1] + way[2] * up[2];
  const beside = way[0] * right[0] + way[1] * right[1] + way[2] * right[2];
  if (Math.abs(above) > Math.abs(beside)) return above > 0 ? 'DODGE UP' : 'DODGE DOWN';
  return beside > 0 ? 'DODGE RIGHT' : 'DODGE LEFT';
}

interface TrailPoint {
  p: Vector3;
  color: Color;
  gain: number;
  width: number;
  age: number;
}

interface Mark {
  /** The ghost it stays with, or -1 when it drifts by itself. */
  on: number;
  p: Vector3;
  v: Vector3;
  color: Color;
  age: number;
  seconds: number;
  from: number;
  to: number;
  gain: number;
  thin: number;
}

/** What is remembered of one ghost between two frames. */
interface Seen {
  p: Vector3;
  hue: string;
  color: Color;
  points: TrailPoint[];
  since: number;
  kick: number;
  word: string;
  wordFor: number;
  isNew: boolean;
}

const newSeen = (): Seen => ({
  p: new Vector3(),
  hue: '',
  color: new Color(),
  points: [],
  since: 0,
  kick: 0,
  word: '',
  wordFor: 0,
  isNew: true,
});

/**
 * Up to four ghosts: glass saucers, their trails, and what shows their moves. All saucers are one draw call, all
 * trails one, all marks one, and each ghost has one sign. Nothing here can cover the pilot's ship.
 */
export class GhostShips {
  readonly object = new Group();
  /** The words for a ghost's moves. Its name stays without them. */
  showWords = true;
  private readonly bodies: InstancedMesh<BufferGeometry, ShaderMaterial>;
  private readonly tint: InstancedBufferAttribute;
  private readonly trails: Trails;
  private readonly spots: Spots;
  private readonly labels = new Labels();
  private readonly seen = Array.from({ length: TUNING.most }, newSeen);
  private readonly marks: Mark[] = [];
  private readonly clear = new ClearSpace();
  private readonly eye = new Vector3();
  private readonly nose = new Vector3();
  private readonly up = new Vector3();
  private readonly turn = new Quaternion();
  private readonly size = new Vector3();
  private readonly matrix = new Matrix4();
  private readonly at = new Vector3();

  constructor(ctx: RenderContext) {
    const geometry = ghostGeometry();
    this.tint = new InstancedBufferAttribute(new Float32Array(TUNING.most * 4), 4);
    this.tint.setUsage(DynamicDrawUsage);
    geometry.setAttribute('aTint', this.tint);
    const glass = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: ghostVert,
      fragmentShader: ctx.glsl(ghostFrag),
      transparent: true,
      premultipliedAlpha: true,
      depthWrite: false,
      side: FrontSide,
    });
    this.bodies = new InstancedMesh(geometry, glass, TUNING.most);
    this.bodies.instanceMatrix.setUsage(DynamicDrawUsage);
    this.bodies.name = 'ghosts';
    this.bodies.frustumCulled = false;
    this.bodies.renderOrder = 56;
    this.trails = new Trails(ctx);
    this.spots = new Spots(ctx);
    this.object.add(this.trails.object, this.bodies, this.spots.object, this.labels.object);
  }

  /** Forgets trails and marks, for a new flight. */
  reset(): void {
    for (const s of this.seen) Object.assign(s, newSeen());
    this.marks.length = 0;
  }

  /**
   * `pilot` is where the pilot's own ship is drawn. A ghost keeps its place in the list while it flies, and null
   * is a place that nobody has now.
   */
  update(
    ships: readonly (GhostShip | null)[],
    pilot: Vector3,
    camera: PerspectiveCamera,
    dt: number,
  ): void {
    const { seen, clear, eye, at, trails, spots, labels, bodies, tint } = this;
    const count = Math.min(TUNING.most, ships.length);
    eye.setFromMatrixPosition(camera.matrixWorld);
    clear.set(pilot, eye);
    const tanHalf = Math.tan((camera.fov * Math.PI) / 360);
    trails.begin();
    spots.begin();
    labels.begin();
    let drawn = 0;
    for (let i = 0; i < TUNING.most; i++) {
      const ghost = ships[i];
      const s = seen[i]!;
      if (!ghost || i >= count) {
        if (!s.isNew) this.forget(i);
        continue;
      }
      this.follow(ghost, s, i, dt);
      trails.add(s, eye, clear);
      const share = clear.at(s.p);
      const far = s.p.distanceTo(eye);
      const { halo, name, word } = TUNING;
      spots.add(s.p, Math.max(halo.size, halo.least * far), s.color, halo.gain * share, 0);
      const body = Math.min(TUNING.grow * TUNING.scale, Math.max(TUNING.scale, TUNING.least * far));
      if (share > 0) {
        const { nose, up } = ghost.pose;
        this.nose.set(nose[0], nose[1], -nose[2]);
        this.up.set(up[0], up[1], -up[2]);
        attitudeOf(this.nose, this.up, this.turn);
        bodies.setMatrixAt(drawn, this.matrix.compose(s.p, this.turn, this.size.setScalar(body)));
        tint.setXYZW(drawn, s.color.r, s.color.g, s.color.b, share);
        drawn += 1;
        const isWord = this.showWords && s.wordFor > 0;
        at.set(0, -1, 0).transformDirection(camera.matrixWorld);
        at.multiplyScalar(word.below + 0.6 * halo.least * far).add(s.p);
        const text = isWord ? s.word : ghost.label;
        const alpha = share * (isWord ? Math.min(1, 4 * s.wordFor) : name.alpha);
        const { x, y, z } = at;
        labels.add(text, s.hue, x, y, z, tanHalf, alpha, isWord ? 1 : name.scale);
      }
    }
    this.drawMarks(dt);
    trails.end();
    spots.end();
    labels.end();
    bodies.count = drawn;
    bodies.visible = drawn > 0;
    bodies.instanceMatrix.needsUpdate = tint.needsUpdate = true;
  }

  /** Its trail, and the marks that go with it. */
  private forget(index: number): void {
    Object.assign(this.seen[index]!, newSeen());
    for (let k = this.marks.length - 1; k >= 0; k--) {
      if (this.marks[k]!.on === index) this.marks.splice(k, 1);
    }
  }

  private follow({ pose, events, color }: GhostShip, s: Seen, index: number, dt: number): void {
    const p = this.at.set(pose.x, pose.y, -pose.z);
    const { slack, speed } = TUNING.jump;
    // Started again, or wound back or on: its old trail has nothing to do with where it is now.
    if (s.isNew || s.p.distanceTo(p) > slack + speed * dt) {
      this.forget(index);
      s.isNew = false;
    }
    if (s.hue !== color) {
      s.hue = color;
      s.color.set(color);
    }
    s.p.copy(p);
    s.wordFor = Math.max(0, s.wordFor - dt);
    for (const e of events) this.show(e, pose, s, index);
    this.trails.grow(s, pose.thrusting, dt);
  }

  private show(
    e: Readonly<ghosts.GhostEvent>,
    pose: Readonly<ghosts.GhostPose>,
    s: Seen,
    index: number,
  ): void {
    const { kick, dodge, stall, skim, hit, ring, jet } = TUNING;
    if (e.name === 'kick') {
      s.kick = TUNING.trail.kick.seconds;
      this.mark(index, s, kick, BOOST);
    } else if (e.name === 'dodge') {
      this.mark(index, s, dodge, s.color);
      const way = this.nose.set(e.way[0], e.way[1], -e.way[2]).normalize();
      for (let k = 0; k < jet.puffs; k++) {
        const f = (k + 1) / jet.puffs;
        const fast = jet.speed[0]! + (jet.speed[1]! - jet.speed[0]!) * f;
        const puff = this.mark(
          -1,
          s,
          { ...jet, thin: 0, gain: jet.gain * (1.2 - 0.7 * f) },
          s.color,
        );
        puff.p.addScaledVector(way, -TUNING.scale);
        puff.v.set(pose.vx, pose.vy, -pose.vz).addScaledVector(way, -fast);
      }
    } else if (e.name === 'stall') this.mark(index, s, stall, s.color);
    else if (e.name === 'skim' || e.name === 'glide' || e.name === 'bounce')
      this.mark(index, s, skim, s.color);
    else if (e.name === 'hit') this.mark(index, s, hit, s.color);
    else if (e.name === 'ring') this.mark(-1, s, ring, s.color);
    const word = moveWord(e, pose);
    if (word === '') return;
    s.word = word;
    s.wordFor = TUNING.word.seconds;
  }

  private mark(
    on: number,
    s: Seen,
    look: { seconds: number; from: number; to: number; gain: number; thin: number },
    color: Color,
  ): Mark {
    const { seconds, from, to, gain, thin } = look;
    const made = {
      ...{ on, p: s.p.clone(), v: new Vector3(), color: color.clone(), age: 0 },
      ...{ seconds, from, to, gain, thin },
    };
    this.marks.push(made);
    if (this.marks.length > TUNING.marks) this.marks.shift();
    return made;
  }

  private drawMarks(dt: number): void {
    const { marks, seen, clear, spots } = this;
    for (let k = marks.length - 1; k >= 0; k--) {
      const m = marks[k]!;
      m.age += dt / m.seconds;
      if (m.age >= 1) {
        marks.splice(k, 1);
        continue;
      }
      if (m.on >= 0) m.p.copy(seen[m.on]!.p);
      else m.p.addScaledVector(m.v, dt);
      const size = m.from + (m.to - m.from) * (1 - (1 - m.age) ** 2);
      spots.add(m.p, size, m.color, m.gain * (1 - m.age) * clear.at(m.p), m.thin);
    }
  }

  dispose(): void {
    this.object.removeFromParent();
    this.bodies.geometry.dispose();
    this.bodies.material.dispose();
    this.bodies.dispose();
    this.trails.dispose();
    this.spots.dispose();
    this.labels.dispose();
  }
}

/** Hull, dome and trim in one, with the paint and the lamps of the trim. */
export function ghostGeometry(): BufferGeometry {
  const parts = [buildHullGeometry(), buildDomeGeometry(), trimGeometry()].map((g) => {
    if (!g.index) return g;
    const flat = g.toNonIndexed();
    g.dispose();
    return flat;
  });
  const total = parts.reduce((n, g) => n + g.getAttribute('position')!.count, 0);
  const all = new BufferGeometry();
  for (const [name, size] of [
    ['position', 3],
    ['normal', 3],
    ['aPaint', 3],
    ['aGlow', 2],
  ] as const) {
    const data = new Float32Array(total * size);
    let at = 0;
    for (const g of parts) {
      const from = g.getAttribute(name);
      if (from) data.set(from.array, at);
      at += g.getAttribute('position')!.count * size;
    }
    all.setAttribute(name, new BufferAttribute(data, size));
  }
  for (const g of parts) g.dispose();
  return all;
}

/** The trails of all ghosts as one strip of quads each, in one draw call. */
class Trails {
  readonly object: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly position: Float32BufferAttribute;
  private readonly color: Float32BufferAttribute;
  private readonly index: BufferAttribute;
  private vertices = 0;
  private indices = 0;
  private readonly side = new Vector3();
  private readonly to = new Vector3();

  constructor(ctx: RenderContext) {
    const points = TUNING.most * (TUNING.trail.capacity + 1);
    this.position = new Float32BufferAttribute(points * 6, 3);
    this.color = new Float32BufferAttribute(points * 8, 4);
    this.index = new BufferAttribute(new Uint16Array(points * 6), 1);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', this.position);
    geometry.setAttribute('aColor', this.color);
    geometry.setIndex(this.index);
    for (const a of [this.position, this.color, this.index]) a.setUsage(DynamicDrawUsage);
    this.object = new Mesh(geometry, addedLight(ribbonVert, ctx.glsl(ribbonFrag)));
    (this.object.material as ShaderMaterial).side = 2;
    this.object.name = 'ghost-trails';
    this.object.frustumCulled = false;
    this.object.renderOrder = 55;
  }

  /** A new point of a ghost's trail when it is time for one, and the old ones fade. */
  grow(s: Seen, thrusting: boolean, dt: number): void {
    const { life, every, capacity, coast, thrust, kick } = TUNING.trail;
    const { points } = s;
    for (const q of points) q.age += dt / life;
    while (points.length > 0 && points[points.length - 1]!.age >= 1) points.pop();
    s.since += dt;
    if (points.length === 0 || s.since >= every * 0.99) {
      s.since = 0;
      const { gain, width } = s.kick > 0 ? kick : thrusting ? thrust : coast;
      const color = s.kick > 0 ? BOOST : s.color;
      points.unshift({ p: s.p.clone(), color, gain, width, age: 0 });
      if (points.length > capacity) points.pop();
    }
    s.kick = Math.max(0, s.kick - dt);
  }

  begin(): void {
    this.vertices = this.indices = 0;
  }

  add({ p, points }: Seen, eye: Vector3, clear: ClearSpace): void {
    const { side, to, position, color, index } = this;
    const { eye: close, leastWidth } = TUNING.trail;
    const head = points[0];
    if (!head) return;
    const n = points.length + 1;
    for (let i = 0; i < n; i++) {
      // One more point at the ship itself, so that the trail never comes off it.
      const q = i === 0 ? head : points[i - 1]!;
      const here = i === 0 ? p : q.p;
      const before = i <= 1 ? p : points[i - 2]!.p;
      const after = i < n - 1 ? points[i]!.p : here;
      side.copy(before).sub(after);
      to.copy(eye).sub(here);
      const far = to.length();
      side.cross(to);
      if (side.lengthSq() < 1e-9) side.set(1, 0, 0);
      side.normalize().multiplyScalar(Math.max(q.width, leastWidth * far));
      const age = i === 0 ? 0 : Math.min(1, q.age);
      const fade = i === n - 1 ? 0 : (1 - age) ** 1.3 * smooth(close.from, close.to, far);
      const light = fade === 0 ? 0 : q.gain * fade * clear.at(here);
      const at = this.vertices + 2 * i;
      for (const k of [0, 1]) {
        const s = 2 * k - 1;
        position.setXYZ(at + k, here.x + s * side.x, here.y + s * side.y, here.z + s * side.z);
        color.setXYZW(at + k, q.color.r * light, q.color.g * light, q.color.b * light, s);
      }
      if (i === n - 1) continue;
      for (const k of [0, 1, 2, 2, 1, 3]) index.setX(this.indices++, at + k);
    }
    this.vertices += 2 * n;
  }

  end(): void {
    this.position.needsUpdate = this.color.needsUpdate = this.index.needsUpdate = true;
    this.object.geometry.setDrawRange(0, this.indices);
    this.object.visible = this.indices > 0;
  }

  dispose(): void {
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}

/** Soft spots and rings that face the camera, all in one draw call. */
class Spots {
  readonly object: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly place: InstancedBufferAttribute;
  private readonly light: InstancedBufferAttribute;
  private count = 0;

  constructor(ctx: RenderContext) {
    const quad = new PlaneGeometry(2, 2);
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute('position', quad.getAttribute('position'));
    geometry.setIndex(quad.index);
    const most = TUNING.marks + TUNING.most;
    this.place = new InstancedBufferAttribute(new Float32Array(most * 4), 4);
    this.light = new InstancedBufferAttribute(new Float32Array(most * 4), 4);
    for (const a of [this.place, this.light]) a.setUsage(DynamicDrawUsage);
    geometry.setAttribute('aPlace', this.place);
    geometry.setAttribute('aLight', this.light);
    this.object = new Mesh(geometry, addedLight(markVert, ctx.glsl(markFrag)));
    this.object.name = 'ghost-marks';
    this.object.frustumCulled = false;
    this.object.renderOrder = 57;
  }

  begin(): void {
    this.count = 0;
  }

  /** `thin` 0 is a soft spot. More makes a ring, thinner the nearer it is to 1. */
  add(p: Vector3, size: number, color: Color, gain: number, thin: number): void {
    if (gain <= 0.001 || this.count >= this.place.count) return;
    this.place.setXYZW(this.count, p.x, p.y, p.z, size);
    this.light.setXYZW(this.count, color.r * gain, color.g * gain, color.b * gain, thin);
    this.count += 1;
  }

  end(): void {
    this.place.needsUpdate = this.light.needsUpdate = true;
    this.object.geometry.instanceCount = this.count;
    this.object.visible = this.count > 0;
  }

  dispose(): void {
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}

const addedLight = (vertexShader: string, fragmentShader: string): ShaderMaterial =>
  new ShaderMaterial({
    ...{ glslVersion: GLSL3, vertexShader, fragmentShader },
    ...{ transparent: true, premultipliedAlpha: true, depthWrite: false },
  });
