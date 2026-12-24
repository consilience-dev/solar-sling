import { exp } from '@/core/dmath';
import { type Body, directionAt, findBody, SYSTEMS, type Vec } from './catalogue';
import { lengthOf, levelAt, turnUp, unitOf, VOYAGE_TUNING, type Voyage } from './flight';
import { LIGHT_SPEED, topSpeedAt } from './laws';

/** What the ship's computer can be told to do: burn the main drive to a body, or set the ship down there. */
export interface Order {
  kind: 'drive' | 'land';
  /** The body it is about, and where on it, degrees east and north. */
  body: string;
  place?: readonly [longitude: number, latitude: number];
  /** Set down right below, instead of at the body's own landing place. */
  isHere?: boolean;
}

const TUNING = {
  /** How quickly the drive brings the ship onto its line and to its speed, 1/s, and the nose, 1/s. */
  push: 2.2,
  turn: 2.4,
  /** The drive goes round a body in its way at this many radii, and climbs at least so steeply near one, as a sine. */
  clear: 1.5,
  climb: 0.6,
  /** It lets go this many radii over the place, and has arrived within so many radii of there. */
  over: 1.1,
  overStar: 9,
  arrive: 0.12,
  /** From this share of light speed on the ship brakes tail first. */
  tail: 0.6,
  land: {
    /** It comes in no flatter than this, m of height for each m of way, and at this share of the way left, 1/s. */
    slope: 0.34,
    close: 0.42,
    /** Sinking at the end: so fast at the ground, m/s, and faster by this for each m of height, 1/s. */
    last: 1.5,
    sink: 0.4,
    /** Over the place within so many m it goes straight down. */
    above: 60,
    push: 1.6,
  },
};

const dot = (a: Readonly<Vec>, b: Readonly<Vec>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** From the ship to a body, whichever system it is in, m. */
export function wayTo(s: Pick<Voyage, 'at' | 'system'>, id: string): Vec {
  const { system, body } = findBody(id);
  const here = SYSTEMS[s.system]!.at;
  const there = SYSTEMS[system]!.at;
  return [0, 1, 2].map((i) => there[i]! - here[i]! + body.at[i]! - s.at[i]!) as Vec;
}

/** Bends a direction round what stands between here and `far` m along it. */
export function roundThings(s: Voyage, d: Vec, far: number, bodies: readonly Body[]): Vec {
  for (const body of bodies) {
    const c: Vec = [body.at[0] - s.at[0], body.at[1] - s.at[1], body.at[2] - s.at[2]];
    const along = dot(c, d);
    if (along <= 0 && lengthOf(c) > body.radius * TUNING.clear) continue;
    if (along > far) continue;
    const room = body.radius * TUNING.clear;
    const gap = lengthOf(c);
    if (gap < room) {
      // Low over it: climb away first.
      const up = unitOf([-c[0], -c[1], -c[2]]);
      const rise = dot(d, up);
      if (rise >= TUNING.climb) continue;
      const level = levelAt(up, d);
      const flat = Math.sqrt(1 - TUNING.climb * TUNING.climb);
      for (let i = 0; i < 3; i++) d[i] = level[i]! * flat + up[i]! * TUNING.climb;
      continue;
    }
    const miss: Vec = [c[0] - d[0] * along, c[1] - d[1] * along, c[2] - d[2] * along];
    const by = lengthOf(miss);
    if (by >= room) continue;
    const side = by > 1 ? miss : levelAt(d, [d[1], d[2], d[0]]);
    unitOf(side);
    // The line that just touches the ball round it.
    const edge = Math.sqrt(gap * gap - room * room);
    const cosine = edge / gap;
    const sine = room / gap;
    unitOf(c);
    const out = levelAt(c, [-side[0], -side[1], -side[2]]);
    for (let i = 0; i < 3; i++) d[i] = c[i]! * cosine + out[i]! * sine;
  }
  return unitOf(d);
}

function pointNose(s: Voyage, goal: Readonly<Vec>, dt: number): void {
  const share = 1 - exp(-TUNING.turn * dt);
  const { nose } = s;
  // Straight behind there is no shortest way round: over the roof.
  const back = dot(nose, goal) < -0.98 ? 0.3 : 0;
  for (let i = 0; i < 3; i++) nose[i] = nose[i]! + (goal[i]! + s.up[i]! * back - nose[i]!) * share;
  unitOf(nose);
  s.up = levelAt(nose, s.up);
}

function steerTo(s: Voyage, goal: Readonly<Vec>, rate: number, dt: number): void {
  const share = 1 - exp(-rate * dt);
  for (let i = 0; i < 3; i++) s.v[i] = s.v[i]! + (goal[i]! - s.v[i]!) * share;
}

/** One step of an order. True once it is done. */
export function steerByComputer(s: Voyage, order: Order, dt: number): boolean {
  return order.kind === 'drive' ? driveTo(s, order, dt) : landAt(s, order, dt);
}

function driveTo(s: Voyage, order: Order, dt: number): boolean {
  const { body } = findBody(order.body);
  const way = wayTo(s, order.body);
  const place = order.place ?? body.site;
  const isStar = body.kind === 'star';
  const over = body.radius * (1 + (isStar ? TUNING.overStar : TUNING.over));
  // Over the place, or on the side of the body that the ship comes from.
  const top: Vec = place ? directionAt(...place) : unitOf([-way[0], -way[1], -way[2]]);
  const aim: Vec = [way[0] + top[0] * over, way[1] + top[1] * over, way[2] + top[2] * over];
  const far = lengthOf(aim);
  const d = roundThings(s, unitOf(aim), far, SYSTEMS[s.system]!.bodies);
  const speed = lengthOf(s.v);
  const most = topSpeedAt(Math.min(Math.max(0, s.height), far));
  s.isTailFirst = speed > most && speed > TUNING.tail * LIGHT_SPEED;
  s.drive = speed > most ? 0.8 : Math.min(1, 0.45 + (most - speed) / most);
  steerTo(s, [d[0] * most, d[1] * most, d[2] * most], TUNING.push, dt);
  // The limit itself falls evenly on the way in, so keeping to it exactly is a smooth brake.
  const now = lengthOf(s.v);
  if (now > most) for (let i = 0; i < 3; i++) s.v[i] = (s.v[i]! * most) / now;
  pointNose(s, s.isTailFirst ? [-d[0], -d[1], -d[2]] : d, dt);
  return far < TUNING.arrive * body.radius;
}

function landAt(s: Voyage, order: Order, dt: number): boolean {
  const { body } = findBody(order.body);
  const { land } = TUNING;
  if (s.near.id !== body.id) return driveTo(s, order, dt) && false;
  const up = unitOf([s.at[0] - body.at[0], s.at[1] - body.at[1], s.at[2] - body.at[2]]);
  const place = order.isHere ? undefined : (order.place ?? body.site);
  const goal = place ? directionAt(...place) : up;
  const flat = Math.sqrt(Math.max(0, 2 - 2 * dot(up, goal))) * body.radius;
  const level = levelAt(up, goal);
  const top = topSpeedAt(Math.max(0, s.height));
  const v: Vec = [0, 0, 0];
  if (flat < land.above) {
    const down = Math.min(top, land.last + land.sink * s.height);
    const across = flat * 0.8;
    for (let i = 0; i < 3; i++) v[i] = level[i]! * across - up[i]! * down;
    turnUp(s, s.height < 200 ? s.normal : up, 1 - exp(-1.5 * dt));
  } else {
    const pace = Math.min(top, land.close * Math.sqrt(flat * flat + s.height * s.height) + 6);
    const want = land.slope * flat;
    // Above the slope it comes down onto it, and below it it climbs.
    const sink = Math.max(-0.6, Math.min(0.9, (s.height - want) / (flat * 0.5 + 200) + 0.3));
    const along = Math.sqrt(1 - sink * sink);
    for (let i = 0; i < 3; i++) v[i] = (level[i]! * along - up[i]! * sink) * pace;
    const lean = Math.max(-0.45, Math.min(0.35, -sink));
    const flatNose = Math.sqrt(1 - lean * lean);
    pointNose(s, unitOf([0, 1, 2].map((i) => level[i]! * flatNose + up[i]! * lean) as Vec), dt);
    const roof = levelAt(s.nose, up);
    const share = 1 - exp(-1.5 * dt);
    for (let i = 0; i < 3; i++) s.up[i] = s.up[i]! + (roof[i]! - s.up[i]!) * share;
    s.up = levelAt(s.nose, unitOf(s.up));
  }
  steerTo(s, v, land.push * (1 + (s.height < 2000 ? 1 : 0)), dt);
  const now = lengthOf(s.v);
  if (now > top) {
    const kept = Math.max(top / now, exp(-VOYAGE_TUNING.brake * dt));
    for (let i = 0; i < 3; i++) s.v[i] = s.v[i]! * kept;
  }
  // Down on its field, the ship's own rules bring it to rest.
  return flat < land.above && s.height < 0.6;
}
