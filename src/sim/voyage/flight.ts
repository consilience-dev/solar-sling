import { exp, log, pow, smoothstep } from '@/core/dmath';
import { createShip, type Ship, type ShipInput, STEP_SECONDS, steerShip } from '../flight';
import type { Ground } from '../ground';
import { cloudsOf, LAWS } from '../planets';
import { type Body, directionAt, SYSTEMS, type Vec } from './catalogue';
import { type Order, steerByComputer } from './computer';
import { gearAt, outsideSeconds, topSpeedAt } from './laws';

/** The flight itself: one ship in one space, from the ground to light speed and down again. */

export const VOYAGE_TUNING = {
  /** From the middle of the ship to the ground under a ship at rest, m. */
  rest: 5.5,
  /** The field under the belly begins to hold the ship so far over that, m, as hard as this, m/s². */
  field: 24,
  hold: 26,
  /** It takes the ship's fall up to this speed, m/s, if the belly faces the ground within this cosine. */
  soft: 32,
  belly: 0.72,
  /** Faster, the hull hits: the shares of the speed that are left, straight out and along the ground. */
  bounce: 0.3,
  scrape: 0.55,
  /** On its field a ship that nobody pushes comes to rest, 1/s, and turns its belly to the ground, 1/s. */
  settle: 1.6,
  /** Slower than the first, m/s, it digs in: the second, 1/s. A slope does not make it creep. */
  grip: [5, 7],
  righting: 1.8,
  /** Slower than this for so long it has landed, m/s and s. */
  still: 0.4,
  landedAfter: 0.4,
  /** How quickly the ship's drive brings it down to the speed for its height, 1/s, and how much speed along the ground counts. */
  brake: 7,
  /** How quickly the engines' gear follows the ship up from the ground, 1/s. On the way down it is never behind. */
  gearing: 3,
  sideways: 0.4,
  /** How the air holds the ship, for each kg/m³ of it, 1/m. It never takes more than this share each second. */
  drag: 0.0008,
  mostDrag: 2,
  /** Below this height the real ground counts and not the smooth ball, m. */
  groundFrom: 90_000,
  /**
   * In deep gas the nearest cloud is what the engines are geared for, and never as if it were nearer than this share of
   * the height in which the gas thins out by e: clouds are as thick as that is long. In Jupiter it is 6 km.
   */
  clouds: 0.25,
  /** Near the depth where it weighs nothing, m, the field takes the ship there, 1/s, no faster than this, m/s. */
  floats: { from: 12_000, settle: 0.5, most: 200, still: 40 },
  /**
   * A body carries the ship along on its way round heavier ones, so that only the difference of their pull is left. It does
   * so up to this many times the distance where it holds a moon, wholly and then not at all, and never past this share of
   * the way to the other.
   */
  carries: { wholly: 1, ends: 2, share: 0.25 },
  /** Points this far apart give the lie of the ground under the ship, m. */
  footprint: 9,
};

export interface Voyage {
  ship: Ship;
  /** Index in `SYSTEMS`. */
  system: number;
  /** m from that system's star. */
  at: Vec;
  /** m of the galaxy for each second aboard. */
  v: Vec;
  nose: Vec;
  up: Vec;
  /** Aboard, and in the galaxy, s. */
  seconds: number;
  outside: number;
  /** The nearest body, how high the ship is over its ground, m, and how high that ground is, m. */
  near: Body;
  height: number;
  ground: number;
  /** How far off the nearest thing is that gives the eye a size: the ground, or in deep gas the clouds too, m. */
  room: number;
  /** Straight up from the ground, taken over the ship's own size. Only set near the ground. */
  normal: Vec;
  /** The height that the engines are geared for: it follows the true one smoothly upward, so rough ground is not felt. */
  gearHeight: number;
  /** What the computer is doing, or null while the hands fly. */
  order: Order | null;
  /** The ship's drive is slowing it down for the ground ahead: how hard, 0 to 1. */
  braking: number;
  /** How strong the main drive pushes, 0 to 1, and whether the ship flies tail first to slow down. */
  drive: number;
  isTailFirst: boolean;
  /** The glow of air on the field, 0 to 1. */
  heat: number;
  landed: boolean;
  slowFor: number;
}

export type VoyageEvent =
  | { type: 'landed'; body: string }
  | { type: 'lifted' }
  | { type: 'hit'; speed: number }
  | { type: 'arrived'; body: string }
  | { type: 'system'; id: string };

/** The ground of a body, if it has any that is known. A body without one is a smooth ball. */
export type Grounds = (id: string) => Ground | undefined;

const dot = (a: Readonly<Vec>, b: Readonly<Vec>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const lengthOf = (a: Readonly<Vec>): number => Math.sqrt(dot(a, a));
export function unitOf(a: Vec): Vec {
  const l = lengthOf(a) || 1;
  a[0] /= l;
  a[1] /= l;
  a[2] /= l;
  return a;
}
const cross = (a: Readonly<Vec>, b: Readonly<Vec>): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** Any direction along the ground. */
export function levelAt(up: Readonly<Vec>, toward: Readonly<Vec>): Vec {
  const k = dot(up, toward);
  const out: Vec = [toward[0] - up[0] * k, toward[1] - up[1] * k, toward[2] - up[2] * k];
  if (lengthOf(out) < 1e-6) return unitOf(cross(up, [up[1], up[2], up[0]]));
  return unitOf(out);
}

/** Without the keel, as PG chose, and with fuel that does not run out: this flight is about the way. */
const SHIP = { keelBite: 0, leadMost: 0, dodgeDistance: 1 };

function newVoyage(system: number, near: Body): Voyage {
  const ship = createShip();
  Object.assign(ship.tuning, SHIP);
  return {
    ...{ ship, system, near, at: [0, 0, 0], v: [0, 0, 0], nose: [0, 0, -1], up: [0, 1, 0] },
    ...{
      seconds: 0,
      outside: 0,
      height: 0,
      ground: 0,
      room: 0,
      gearHeight: 0,
      normal: [0, 1, 0],
      order: null,
    },
    ...{ braking: 0, drive: 0, isTailFirst: false, heat: 0, landed: false, slowFor: 0 },
  };
}

/** A ship over a place of a body, `height` m over its ground. At 0 it rests there. Over deep gas `height` counts from where the pressure is 1 bar, and may be less than 0. It looks `toward` a direction. */
export function createVoyage(
  bodyId: string,
  grounds: Grounds,
  height = 0,
  place?: readonly [longitude: number, latitude: number],
  toward: Readonly<Vec> = [0, 1, 0],
): Voyage {
  const system = SYSTEMS.findIndex((s) => s.bodies.some((b) => b.id === bodyId));
  const body = SYSTEMS[system]?.bodies.find((b) => b.id === bodyId);
  if (!body) throw new Error(`No such body: ${bodyId}`);
  const s = newVoyage(system, body);
  const up = directionAt(...(place ?? body.site ?? [0, 0]));
  const ground = grounds(bodyId)?.height(up[0], up[1], up[2]) ?? 0;
  const out = body.radius + ground + VOYAGE_TUNING.rest + height;
  for (let i = 0; i < 3; i++) s.at[i] = body.at[i]! + up[i]! * out;
  s.up = [...up];
  s.nose = levelAt(up, toward);
  s.landed = height === 0 && floatsAt(body) === null;
  look(s, grounds);
  s.gearHeight = s.room;
  if (s.landed) s.up = [...s.normal];
  s.nose = levelAt(s.up, s.nose);
  return s;
}

const away: Vec = [0, 0, 0];

/** Bases and tops of a body's clouds over its radius, m. Worked out once. */
const decks = new Map<string, readonly (readonly [base: number, top: number])[]>();
function decksOf(body: Body): readonly (readonly [number, number])[] {
  let list = decks.get(body.id);
  if (!list) {
    const layers = (body.world && cloudsOf(body.world)?.layers) ?? [];
    list = layers.map((l) => [l.base * 1000, l.top * 1000] as const);
    decks.set(body.id, list);
  }
  return list;
}

/** The depth at which a ship in this gas comes to rest, m over the radius and so less than 0. Null over a ground. */
export const floatsAt = (body: Body): number | null =>
  body.world?.gas ? -1000 * body.world.gas.floats.depth : null;

/** Finds the nearest body and how high the ship is over it. */
export function look(s: Voyage, grounds: Grounds): void {
  let best = Number.POSITIVE_INFINITY;
  for (const body of SYSTEMS[s.system]!.bodies) {
    const x = s.at[0] - body.at[0];
    const y = s.at[1] - body.at[1];
    const z = s.at[2] - body.at[2];
    const over = Math.sqrt(x * x + y * y + z * z) - body.radius;
    if (over < best) {
      best = over;
      s.near = body;
    }
  }
  s.height = best - VOYAGE_TUNING.rest;
  s.ground = 0;
  s.room = Math.max(0, s.height);
  const { near } = s;
  for (let i = 0; i < 3; i++) away[i] = s.at[i]! - near.at[i]!;
  unitOf(away);
  s.normal[0] = away[0];
  s.normal[1] = away[1];
  s.normal[2] = away[2];
  const floats = floatsAt(near);
  if (floats !== null) {
    // No ground: the ship sinks until the gas is as heavy as itself.
    s.ground = floats;
    s.height = best - floats;
    let clouds = Number.POSITIVE_INFINITY;
    for (const [base, top] of decksOf(near))
      clouds = Math.min(clouds, Math.max(0, best - top, base - best));
    s.room = Math.min(
      Math.max(0, s.height),
      clouds + VOYAGE_TUNING.clouds * (near.air?.height ?? 0),
    );
    return;
  }
  if (best > VOYAGE_TUNING.groundFrom) return;
  const ground = grounds(near.id);
  if (!ground) return;
  s.ground = ground.height(away[0], away[1], away[2]);
  s.height -= s.ground;
  s.room = Math.max(0, s.height);
  if (s.height > 4 * VOYAGE_TUNING.field) return;
  // How the ground lies under the whole ship: a stone under its middle does not tip it.
  const side = levelAt(away, [away[1], away[2], away[0]]);
  const ahead = cross(away, side);
  const d = VOYAGE_TUNING.footprint;
  const at = (a: Readonly<Vec>, k: number): number => {
    const p = unitOf([
      away[0] + (a[0] * k) / near.radius,
      away[1] + (a[1] * k) / near.radius,
      away[2] + (a[2] * k) / near.radius,
    ]);
    return ground.height(p[0], p[1], p[2], 3);
  };
  const e = (at(side, d) - at(side, -d)) / (2 * d);
  const n = (at(ahead, d) - at(ahead, -d)) / (2 * d);
  for (let i = 0; i < 3; i++) s.normal[i] = away[i]! - side[i]! * e - ahead[i]! * n;
  unitOf(s.normal);
}

/** kg/m³ of a body's air so high over its radius, m. Deep gas goes on under it, and is thicker and warmer there. */
export function airAt({ air, world }: Pick<Body, 'air' | 'world'>, height: number): number {
  if (!air) return 0;
  const gas = world?.gas;
  if (!gas || height >= 0) return air.density * exp(-Math.max(0, height) / air.height);
  const warmer = 1 + (gas.rise * -height) / 1000 / gas.kelvin;
  return air.density * pow(warmer, 1 / LAWS.warms - 1);
}

/** What a gauge on the hull shows in deep gas, so high over the level of 1 bar, m: bar and K. Null over a ground. */
export function gaugeAt(body: Body, height: number): { bar: number; kelvin: number } | null {
  const gas = body.world?.gas;
  if (!gas || !body.air) return null;
  // Over a tenth of a bar the gas gets no colder.
  const least = gas.kelvin * pow(0.1, LAWS.warms);
  if (height > 0) {
    const kelvin = Math.max(least, gas.kelvin - (gas.rise * height) / 1000);
    return { bar: exp(-height / body.air.height), kelvin };
  }
  const kelvin = gas.kelvin - (gas.rise * height) / 1000;
  return { bar: pow(kelvin / gas.kelvin, 1 / LAWS.warms), kelvin };
}

/** One step of the whole. */
export function stepVoyage(
  s: Voyage,
  input: ShipInput,
  grounds: Grounds,
  tell: (event: VoyageEvent) => void,
  dt = STEP_SECONDS,
): void {
  look(s, grounds);
  const share = 1 - exp(-VOYAGE_TUNING.gearing * dt);
  s.gearHeight = Math.min(s.room, s.gearHeight + (s.room - s.gearHeight) * share);
  const gear = gearAt(s.gearHeight);
  s.drive = 0;
  s.isTailFirst = false;
  s.braking = 0;
  const isAtRest = s.landed;
  if (s.order) {
    s.landed = false;
    s.ship.thrusting = false;
    s.ship.reverse = 0;
    if (steerByComputer(s, s.order, dt)) {
      if (s.order.kind === 'drive') tell({ type: 'arrived', body: s.order.body });
      s.order = null;
    }
  } else byHand(s, input, gear, dt);

  const pushed = s.order !== null || s.ship.thrusting || s.ship.reverse > 0 || lengthOf(s.v) > 1;
  if (s.landed && !pushed) {
    s.v.fill(0);
    s.seconds += dt;
    s.outside += dt;
    return;
  }
  if (isAtRest) {
    s.landed = false;
    s.slowFor = 0;
    tell({ type: 'lifted' });
  }
  if (!s.order) {
    fall(s, dt);
    meetAir(s, dt);
    holdBack(s, dt);
  } else if (s.order.kind === 'land') meetAir(s, 0);
  else s.heat = 0;
  if (floatsAt(s.near) === null) meetGround(s, dt, tell);
  else float(s, dt, tell);
  for (let i = 0; i < 3; i++) s.at[i] = s.at[i]! + s.v[i]! * dt;
  s.seconds += dt;
  s.outside += dt * outsideSeconds(lengthOf(s.v));
  changeSystem(s, tell);
}

/** The hands fly the ship of every other flight. Only its gear is this flight's own. */
function byHand(s: Voyage, input: ShipInput, gear: number, dt: number): void {
  const { ship } = s;
  ship.vx = s.v[0] / gear;
  ship.vy = s.v[1] / gear;
  ship.vz = -s.v[2] / gear;
  ship.nose = [s.nose[0], s.nose[1], -s.nose[2]];
  ship.up = [s.up[0], s.up[1], -s.up[2]];
  const right = cross(s.nose, s.up);
  ship.right = [right[0], right[1], -right[2]];
  ship.fuel = ship.tuning.maxFuel;
  steerShip(ship, input, () => {}, dt);
  s.v[0] = ship.vx * gear;
  s.v[1] = ship.vy * gear;
  s.v[2] = -ship.vz * gear;
  s.nose = [ship.nose[0], ship.nose[1], -ship.nose[2]];
  s.up = [ship.up[0], ship.up[1], -ship.up[2]];
}

/** Every mass of the system pulls, by Newton's rule and at its true strength. */
function fall(s: Voyage, dt: number): void {
  const { near } = s;
  for (const body of SYSTEMS[s.system]!.bodies) {
    const x = body.at[0] - s.at[0];
    const y = body.at[1] - s.at[1];
    const z = body.at[2] - s.at[2];
    const d2 = Math.max(body.radius * body.radius * 0.8, x * x + y * y + z * z);
    let k = (body.pull * body.radius * body.radius * dt) / (d2 * Math.sqrt(d2));
    // The gas where the ship comes to rest carries it, and thicker gas lifts it.
    const floats = body === near ? floatsAt(body) : null;
    if (floats !== null) k *= 1 - airAt(body, s.height + s.ground) / airAt(body, floats);
    s.v[0] += x * k;
    s.v[1] += y * k;
    s.v[2] += z * k;
    if (body !== near) carry(s, body, dt);
  }
}

/** The nearest body falls toward the others too, and takes a ship near it along. Bodies stand still here, so what it falls is taken off. */
function carry(s: Voyage, other: Body, dt: number): void {
  const { near } = s;
  const x = other.at[0] - near.at[0];
  const y = other.at[1] - near.at[1];
  const z = other.at[2] - near.at[2];
  const d2 = x * x + y * y + z * z;
  const d = Math.sqrt(d2);
  const weighs = other.pull * other.radius * other.radius;
  const own = near.pull * near.radius * near.radius;
  const { wholly, ends, share } = VOYAGE_TUNING.carries;
  // Hill's distance: closer than that, a moon stays with its planet.
  const holds = d * Math.min(share / ends, pow(own / (3 * weighs), 1 / 3));
  const from = s.height + s.ground + near.radius;
  const part = 1 - smoothstep(wholly * holds, ends * holds, from);
  const k = (part * weighs * dt) / (d2 * d);
  s.v[0] -= x * k;
  s.v[1] -= y * k;
  s.v[2] -= z * k;
}

/** Air holds the ship back a little, and glows on its field at speed. */
function meetAir(s: Voyage, dt: number): void {
  const { drag, mostDrag } = VOYAGE_TUNING;
  const thick = airAt(s.near, s.height + s.ground);
  const speed = lengthOf(s.v);
  // The heat on a hull goes by the root of the air's thickness and the cube of the speed.
  const fast = speed / 1000;
  const power = Math.sqrt(thick) * fast * fast * fast;
  s.heat = Math.min(1, Math.max(0, log(1 + power * 4) / 4.5 - 0.12));
  const lost = Math.min(mostDrag, drag * thick * speed) * dt;
  for (let i = 0; i < 3; i++) s.v[i] = s.v[i]! * (1 - lost);
}

/** Toward the ground the drive holds the ship to the speed for its height. Away from it nothing holds it. */
function holdBack(s: Voyage, dt: number): void {
  const { brake, sideways } = VOYAGE_TUNING;
  const { near } = s;
  for (let i = 0; i < 3; i++) away[i] = s.at[i]! - near.at[i]!;
  unitOf(away);
  const out = dot(s.v, away);
  const speed = lengthOf(s.v);
  const along = Math.sqrt(Math.max(0, speed * speed - out * out));
  const down = Math.max(0, -out);
  const aside = sideways * along;
  const counts = Math.sqrt(down * down + aside * aside);
  const most = topSpeedAt(s.room);
  if (counts <= most) return;
  const kept = Math.max(most / counts, exp(-brake * dt));
  s.braking = Math.min(1, (1 - kept) / (0.5 * dt));
  for (let i = 0; i < 3; i++) s.v[i] = s.v[i]! * kept;
}

/** Where the gas is as heavy as the ship, one that nobody pushes comes to rest. */
function float(s: Voyage, dt: number, tell: (event: VoyageEvent) => void): void {
  const { from, settle, most, still } = VOYAGE_TUNING.floats;
  if (Math.abs(s.height) > from || s.ship.thrusting || s.ship.reverse > 0 || s.order) {
    s.slowFor = 0;
    return;
  }
  // What is left of its weight is little here, so its field takes it the last of the way.
  const out = -s.height * settle * 0.5;
  const kept = exp(-settle * dt);
  for (let i = 0; i < 3; i++) {
    const goal = s.normal[i]! * Math.max(-most, Math.min(most, out));
    s.v[i] = goal + (s.v[i]! - goal) * kept;
  }
  turnUp(s, s.normal, 1 - exp(-settle * dt));
  const isStill = lengthOf(s.v) < VOYAGE_TUNING.still && Math.abs(s.height) < still;
  s.slowFor = isStill ? s.slowFor + dt : 0;
  if (s.slowFor < VOYAGE_TUNING.landedAfter) return;
  s.landed = true;
  s.v.fill(0);
  tell({ type: 'landed', body: s.near.id });
}

function meetGround(s: Voyage, dt: number, tell: (event: VoyageEvent) => void): void {
  const t = VOYAGE_TUNING;
  if (s.height > t.field) {
    s.slowFor = 0;
    return;
  }
  const { normal: n } = s;
  const into = -dot(s.v, n);
  const isBelly = dot(s.up, n) > t.belly;
  const over = Math.max(0, s.height);
  if (isBelly && into > 0 && into < t.soft) {
    // It stops what comes in, and gives none of it back.
    const most = Math.sqrt(2 * t.hold * over);
    if (into > most) for (let i = 0; i < 3; i++) s.v[i] = s.v[i]! + n[i]! * (into - most);
  } else if (over <= 0 && into > 0) {
    for (let i = 0; i < 3; i++) {
      const along = s.v[i]! + n[i]! * into;
      s.v[i] = along * t.scrape + n[i]! * into * t.bounce;
    }
    if (into > 3) tell({ type: 'hit', speed: into });
  }
  if (s.height < 0) {
    // Out of the rock, straight up.
    for (let i = 0; i < 3; i++) away[i] = s.at[i]! - s.near.at[i]!;
    unitOf(away);
    for (let i = 0; i < 3; i++) s.at[i] = s.at[i]! - away[i]! * s.height;
    s.height = 0;
  }
  if (s.ship.thrusting || s.ship.reverse > 0 || !isBelly || over > t.rest) {
    s.slowFor = 0;
    return;
  }
  const kept = exp(-(lengthOf(s.v) < t.grip[0]! ? t.grip[1]! : t.settle) * dt);
  const up = dot(s.v, n);
  for (let i = 0; i < 3; i++) s.v[i] = (s.v[i]! - n[i]! * up) * kept + n[i]! * up;
  turnUp(s, n, 1 - exp(-t.righting * dt));
  s.slowFor = lengthOf(s.v) < t.still ? s.slowFor + dt : 0;
  if (s.slowFor < t.landedAfter) return;
  s.landed = true;
  s.v.fill(0);
  tell({ type: 'landed', body: s.near.id });
}

/** Brings the roof toward a direction by a share of the way, and keeps nose and roof square. */
export function turnUp(s: Voyage, goal: Readonly<Vec>, share: number): void {
  for (let i = 0; i < 3; i++) s.up[i] = s.up[i]! + (goal[i]! - s.up[i]!) * share;
  unitOf(s.up);
  s.nose = levelAt(s.up, s.nose);
}

/** Half way to another star that one becomes the middle of everything. Nobody sees it: the numbers only start anew. */
function changeSystem(s: Voyage, tell: (event: VoyageEvent) => void): void {
  const here = SYSTEMS[s.system]!.at;
  const own = dot(s.at, s.at);
  for (let i = 0; i < SYSTEMS.length; i++) {
    if (i === s.system) continue;
    const there = SYSTEMS[i]!.at;
    const x = s.at[0] - (there[0] - here[0]);
    const y = s.at[1] - (there[1] - here[1]);
    const z = s.at[2] - (there[2] - here[2]);
    if (x * x + y * y + z * z >= own) continue;
    s.system = i;
    s.at = [x, y, z];
    tell({ type: 'system', id: SYSTEMS[i]!.id });
    return;
  }
}
