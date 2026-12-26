import {
  type BufferGeometry,
  type Camera,
  Color,
  GLSL3,
  Group,
  InstancedBufferGeometry,
  Mesh,
  OctahedronGeometry,
  ShaderMaterial,
  TorusGeometry,
  Vector3,
} from 'three';
import type { momentum } from '@/sim';
import { GAME_COLORS } from '../core/palettes';
import type { RenderContext } from '../core/types';
import { Instances } from '../cruise/marks';
import type { AheadRims } from './ahead';
import type { ApproachRim } from './approach';
import ringFrag from './glsl/ring.frag.glsl?raw';
import ringVert from './glsl/ring.vert.glsl?raw';
import { colorOf, DESTINATION, isFree, isLight, isShut, placeOf } from './rings';
import { SHUT } from './shutter';

type FlightLeg = momentum.FlightLeg;
type FlightState = momentum.FlightState;

const TUNING = {
  /** Thickness of the tube, as a share of the ring's radius. */
  tube: 0.08,
  segments: 24,
  around: 144,
  acrossTube: 14,
  /** Lamp size as a share of the radius, and how fast the lights run, 1/s. */
  lamp: 0.03,
  runs: 0.8,
  /** Fine detail is there at the first distance and gone at the second, cu. */
  close: [70, 220] as const,
  /** Between these the light of the strip spreads over the whole tube, cu. */
  wash: [250, 700] as const,
  /** Light of the locked ring, the others and the ones already taken. */
  light: { locked: 1.5, later: 0.5, taken: 0.03, dim: 0.45 },
  /** Buoys on the axis at both sides: the distance between them tells how far away the ring is. */
  buoys: { every: 50, count: 6, size: 2.6, later: 0.35 },
  /** Buoys count while the ship is within this many radii of the ring's axis. */
  heard: 3,
  /** A buoy shrinks when it comes near the ship or the camera, cu. */
  room: { from: 26, gone: 8 },
};

/** Where the ship and the camera are. */
interface Eyes {
  ship: Vector3;
  eye: Vector3;
}

/** One ring's light on the rocks. */
export interface RingLamp {
  middle: Vector3;
  normal: Vector3;
  radius: number;
  color: Color;
  gain: number;
}

const LAYOUT = { iPlace: 4, iNormal: 3, iColor: 3, iState: 4, iRim: 4 };
const DARK = [0, 0, 0, 0] as const;
const float = (x: number) => x.toFixed(5);

/** The rings as solid things at their true place and size, with approach lights along their axes. */
export class SolidRings {
  readonly object = new Group();
  /** The two rings nearest to the ship that are still lit. */
  readonly lamps: RingLamp[] = [];
  private readonly rings: Instances;
  private readonly buoys: Instances;
  private readonly time: { value: number };
  private readonly middle = new Vector3();
  private readonly normal = new Vector3();
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  /** Buoys flown past on the way in to a ring, since the start. A tick for each tells the closing speed. */
  passed = 0;
  /** The last ring is drawn by something else. Its buoys and its light on the rocks stay. */
  isLastHidden = false;
  private step: { ring: momentum.FlightGate; left: number } | null = null;
  private eyes: Eyes = { ship: new Vector3(), eye: new Vector3() };

  constructor(ctx: RenderContext, leg: FlightLeg) {
    const { tube, segments, around, acrossTube, lamp, runs, close, wash, buoys } = TUNING;
    this.time = ctx.shared.uTime;
    const most = leg.gates.length + 1;
    const defines = {
      ...{ SEGMENTS: float(segments), TUBE: float(tube), LAMP: float(lamp), RUNS: float(runs) },
      CLOSE: `vec2(${close.map(float).join(', ')})`,
      WASH: `vec2(${wash.map(float).join(', ')})`,
    };
    const add = (name: string, shape: BufferGeometry, count: number, more = {}): Instances => {
      const geometry = new InstancedBufferGeometry();
      geometry.setIndex(shape.index);
      for (const key of ['position', 'normal', 'uv'])
        geometry.setAttribute(key, shape.getAttribute(key));
      const pool = new Instances(geometry, count, LAYOUT);
      const material = new ShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: ringVert,
        fragmentShader: ctx.glsl(ringFrag),
        uniforms: { uTime: this.time },
        defines: { ...defines, ...more },
      });
      const mesh = new Mesh(geometry, material);
      mesh.name = name;
      mesh.frustumCulled = false;
      this.object.add(mesh);
      return pool;
    };
    this.rings = add('solid-rings', new TorusGeometry(1, tube, acrossTube, around), most);
    const lights = most * 2 * buoys.count;
    this.buoys = add('ring-buoys', new OctahedronGeometry(1, 1), lights, { BUOY: '' });
  }

  /** `chain` is the share of a ring chain's time that is left, or -1 without one. */
  update(
    leg: FlightLeg,
    s: FlightState,
    { ship, eye }: Eyes,
    lock: number,
    chain: number,
    ahead?: AheadRims,
    approach?: ApproachRim,
    /** The ring that `approach` is about, if it is not the locked one: at a star it is the gate behind it. */
    told = lock,
  ): void {
    this.eyes = { ship, eye };
    this.count(leg, s, ship);
    const { light } = TUNING;
    const { rings, buoys, lamps } = this;
    rings.count = buoys.count = lamps.length = 0;
    // What the flight says of the locked ring goes before the plain white of what the drift takes.
    const said = (white: number) => {
      if (!approach?.level) return [white, white, white, 0];
      const { color, dashes } = approach;
      const level = approach.level * approach.beat * (told === lock ? 1 : light.dim);
      return [color.r * level, color.g * level, color.b * level, dashes];
    };
    const lockedGain =
      light.locked * (approach?.beat ?? 1) * (told === lock ? (approach?.glow ?? 1) : 1);
    const tinted = (own: Color) => approach?.tint(own, new Color()) ?? own;
    if (!isFree(leg)) {
      leg.gates.forEach((g, i) => {
        if (isLight(g)) return;
        const locked = i === lock;
        const gain = s.gateTaken[i] ? light.taken : locked ? lockedGain : light.later;
        const white = ahead?.of('gates', i) ?? 0;
        const rim = s.gateTaken[i] ? DARK : locked ? said(white) : [white, white, white, 0];
        const color = locked ? tinted(colorOf(g)) : colorOf(g);
        this.put(g, color, gain, locked ? chain : -1, g.isBonus ? 0 : i + 1, rim);
      });
      const last = lock === DESTINATION;
      const gain = last ? lockedGain : light.later;
      const shut = isShut(leg, s);
      const own = shut ? SHUT : GAME_COLORS.anchor;
      const color = last ? tinted(own) : own;
      this.put(
        leg.destination,
        color,
        gain,
        last ? chain : -1,
        0,
        told === DESTINATION ? said(0) : DARK,
        !shut,
        true,
      );
    }
    rings.upload();
    buoys.upload();
    lamps.sort((p, q) => p.middle.distanceTo(ship) - q.middle.distanceTo(ship));
    lamps.length = Math.min(lamps.length, 2);
  }

  /** Where the ring stands whose buoys are counted: -1 is far to the left of the picture, 1 far to the right. */
  side(camera: Camera): number {
    if (!this.step) return 0;
    placeOf(this.step.ring, this.middle, this.normal);
    this.a.setFromMatrixColumn(camera.matrixWorld, 0);
    return this.middle
      .sub(this.b.setFromMatrixPosition(camera.matrixWorld))
      .normalize()
      .dot(this.a);
  }

  /** Which buoy of its ring was passed last: 0 is the farthest out. */
  get last(): number {
    return this.step ? Math.max(0, TUNING.buoys.count - this.step.left) : 0;
  }

  /** Counts the buoys of the nearest open ring as the ship comes level with them, while it closes in. */
  private count(leg: FlightLeg, s: FlightState, ship: Vector3): void {
    const { every, count } = TUNING.buoys;
    const { middle, normal, a } = this;
    let nearest: momentum.FlightGate | null = null;
    let least = Infinity;
    const look = (ring: momentum.FlightGate) => {
      placeOf(ring, middle, normal);
      const away = middle.distanceTo(ship);
      if (away < least) [least, nearest] = [away, ring];
    };
    if (!isFree(leg)) {
      leg.gates.forEach((g, i) => {
        if (!s.gateTaken[i] && !isLight(g)) look(g);
      });
      if (!isShut(leg, s)) look(leg.destination);
    }
    const last = this.step;
    this.step = null;
    if (!nearest) return;
    const ring: momentum.FlightGate = nearest;
    placeOf(ring, middle, normal);
    a.copy(ship).sub(middle);
    const along = Math.abs(a.dot(normal));
    const beside = Math.sqrt(Math.max(0, a.lengthSq() - along * along));
    if (beside > ring.radius * TUNING.heard) return;
    const left = Math.min(count + 1, Math.ceil(along / every));
    if (last?.ring === ring && left < last.left) this.passed += last.left - Math.max(1, left);
    this.step = { ring, left: Math.max(1, left) };
  }

  private put(
    ring: momentum.FlightGate,
    color: Color,
    gain: number,
    chain: number,
    number: number,
    rim: readonly number[],
    /** Lights lead only to a ring that lets the ship through. */
    leads = true,
    isLast = false,
  ): void {
    const { middle, normal, a, rings, buoys, lamps } = this;
    const { light, room } = TUNING;
    const { ship, eye } = this.eyes;
    placeOf(ring, middle, normal);
    if (!(this.isLastHidden && isLast))
      this.write(rings, middle, ring.radius, color, [gain, chain, number, 0], rim);
    if (gain <= light.taken) return;
    lamps.push({
      ...{ middle: middle.clone(), normal: normal.clone(), radius: ring.radius },
      ...{ color, gain },
    });
    if (!leads) return;
    const { every, count, size, later } = TUNING.buoys;
    const bright = gain > light.later ? 1 : later;
    for (let i = 1; i <= count; i++)
      for (const side of [-1, 1]) {
        a.copy(middle).addScaledVector(normal, side * i * every);
        const free =
          (Math.min(a.distanceTo(ship), a.distanceTo(eye)) - room.gone) / (room.from - room.gone);
        if (free <= 0) continue;
        this.write(buoys, a, size * Math.min(1, free), color, [bright, -1, 0, i / count]);
      }
  }

  private write(
    pool: Instances,
    at: Vector3,
    size: number,
    { r, g, b }: Color,
    state: readonly number[],
    rim: readonly number[] = DARK,
  ): void {
    const i = pool.next();
    if (i < 0) return;
    const { x, y, z } = this.normal;
    pool.array(0).set([at.x, at.y, at.z, size], i * 4);
    pool.array(1).set([x, y, z], i * 3);
    pool.array(2).set([r, g, b], i * 3);
    pool.array(3).set(state, i * 4);
    pool.array(4).set(rim, i * 4);
  }

  dispose(): void {
    this.object.removeFromParent();
    for (const { geometry, material } of this.object.children as Mesh<
      InstancedBufferGeometry,
      ShaderMaterial
    >[]) {
      geometry.dispose();
      material.dispose();
    }
    this.object.clear();
  }
}
