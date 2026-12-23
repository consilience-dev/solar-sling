import { DT, SHIP_RADIUS_CU } from '@/contracts/units';
import { lerp, PI } from '@/core/dmath';
import { dodged, type Flight, pace } from './step';
import type { FlightInput } from './types';

/** Test pilots. They measure whether a leg is dangerous to a careless pilot and fair to a good one. */
export type Pilot = (s: Flight) => FlightInput;

/** How to get to a new side velocity: turn and push, or at once. */
type Means = 'thrust' | 'dodge' | 'boost';

/** What is held for a dodge, in either frame. */
type Stick = Pick<FlightInput, 'pitch' | 'yaw' | 'dirX' | 'dirY'>;

/** A side velocity or a direction across the leg. */
interface Side {
  x: number;
  y: number;
}

const TUNING = {
  /** Stick per radian off the wanted direction, and per rad/s of turn. */
  aim: 5,
  damp: 0.9,
  /** The nose is close enough to push (cosine). */
  aligned: 0.9,
  /** Room a pilot leaves beside a rock, cu. */
  casualRoom: 8,
  aceRoom: 14,
  /** Less room than this counts as a hit when there is no time for more, cu. */
  aceClose: 6,
  /** Longest piece of a bend that it takes as straight, s. */
  aceBend: 0.5,
  /** The casual pilot sees a rock this long before it would hit, s, and reacts this much later. */
  casualSight: 1,
  casualDelay: 0.4,
  /** Side velocity that is good enough, cu/s. */
  casualSlack: 12,
  /** It corrects its course as if the end were at least this far off, s. */
  casualSoon: 3,
  aceSlack: 3,
  /** The careful pilot looks this far ahead, s, and plans this often, s. */
  aceSight: 6,
  acePlan: 0.1,
  /** Changes of side velocity it weighs up, cu/s, each in this many directions. */
  aceChanges: [8, 16, 28, 45, 70, 100, 140],
  aceDirections: 16,
  /** Seconds lost to starting and stopping a turn. */
  aceTurn: 0.3,
  /** What it weighs: a hit against its nearness, the way to the gate, fuel spent, and wisps when it is low. */
  aceFear: 4000,
  aceHaste: 0.2,
  aceSoon: 0.3,
  aceGateSoon: 10,
  aceGateMost: 5,
  aceThrift: 0.35,
  aceWorry: 1.5,
  aceLoyalty: 10,
  aceWisp: 25,
  aceBoostPrice: 30,
  /** The one charge is worth keeping for when it matters. */
  aceDodgePrice: 20,
};

export const idle = (): FlightInput => ({
  engine: 'rocket',
  pitch: 0,
  yaw: 0,
  roll: 0,
  thrust: false,
  boost: false,
  dodge: false,
  dirX: 0,
  dirY: 0,
});

/** Holds thrust and never turns. */
export function straightPilot(): Pilot {
  return () => ({ ...idle(), thrust: true });
}

/**
 * Aims for the destination and sees a rock only when it is close, and late. A person who does not know the
 * game yet, but dodges when it gets a fright.
 */
export function casualPilot(): Pilot {
  const delay = Math.round(TUNING.casualDelay / DT);
  const seen: number[] = [];
  let away: { rock: number; x: number; y: number } | null = null;
  return (s) => {
    const { destination } = s.leg;
    const left = Math.max(TUNING.casualSoon, (destination.z - s.z) / s.vz);
    const sight = TUNING.casualSight;
    const threat = nextHit(
      s,
      { x: s.x, y: s.y, vx: s.vx, vy: s.vy, from: 0, to: sight },
      TUNING.casualRoom,
    );
    seen.push(threat.rock);
    const noticed = seen.length > delay ? seen.shift()! : -1;
    if (noticed < 0) away = null;
    else if (away?.rock !== noticed) away = { rock: noticed, ...awayFrom(s, noticed) };
    if (away) {
      const hands = push(s, away.x, away.y);
      return s.dodgeReady === 1 && !s.dodgeWasDown
        ? { ...hands, dodge: true, ...stickTo(s, away) }
        : hands;
    }
    const wantX = (destination.x - s.x) / left - s.vx;
    const wantY = (destination.y - s.y) / left - s.vy;
    const isNeeded = Math.sqrt(wantX * wantX + wantY * wantY) > TUNING.casualSlack;
    return isNeeded ? push(s, wantX, wantY) : idle();
  };
}

/**
 * Sees everything, flies the gates, spends fuel sparingly, refills it on the way and is never hit. A course
 * is fair if it gets through without the dodge.
 */
export function carefulPilot({ dodges = true } = {}): Pilot {
  let wait = 0;
  let goal: Side = { x: 0, y: 0 };
  return (s) => {
    wait -= DT;
    if (wait <= 0) {
      wait = TUNING.acePlan;
      const next = plan(s, goal, dodges);
      goal = next.goal;
      if (next.means === 'boost') return { ...idle(), boost: true };
      if (next.stick) return { ...idle(), dodge: true, ...next.stick };
    }
    const x = goal.x - s.vx;
    const y = goal.y - s.vy;
    return Math.sqrt(x * x + y * y) > TUNING.aceSlack ? push(s, x, y) : idle();
  };
}

/** The stick that dodges as nearly along `way` as the ship can. */
function stickTo({ up, right }: Flight, { x, y }: Side): Stick {
  const inv = 1 / (distance({ x, y }, { x: 0, y: 0 }) || 1);
  const above = (x * up[0] + y * up[1]) * inv;
  const beside = (x * right[0] + y * right[1]) * inv;
  const held = Math.sqrt(above * above + beside * beside) || 1;
  return { pitch: above / held, yaw: beside / held, dirX: x * inv, dirY: y * inv };
}

/** The side velocity that misses every rock ahead and leads to the next gate at the least cost. */
function plan(
  s: Flight,
  goal: Side,
  dodges: boolean,
): { goal: Side; means: Means; stick: Stick | null } {
  const next = s.leg.gates.find((g) => g.z > s.z + 1) ?? s.leg.destination;
  const time = Math.max(TUNING.aceSoon, (next.z - s.z) / s.vz);
  const to = { x: (next.x - s.x) / time, y: (next.y - s.y) / time };
  const wisps = s.leg.wisps.filter((o, i) => {
    const until = (o.z - s.z) / s.vz;
    return (
      s.wispTaken[i] === 0 && until > TUNING.aceTurn && until < TUNING.aceSight && o.z < next.z
    );
  });
  const thirst = 1 - s.fuel / s.tuning.maxFuel;
  const thrift = TUNING.aceThrift * (1 + TUNING.aceWorry * thirst * thirst);
  let best = goal;
  let means: Means = 'thrust';
  let stick: Stick | null = null;
  let least = Number.POSITIVE_INFINITY;
  const now = { x: s.vx, y: s.vy };
  const afford = (s.fuel / s.tuning.fuelBurn) * s.tuning.thrustSide;
  const ahead = rocksAhead(s, TUNING.aceSight, TUNING.aceRoom);
  const consider = (v: Side, bonus: number, by: Means = 'thrust', held: Stick | null = null) => {
    const change = distance(v, now);
    if (change > afford && by === 'thrust') return;
    // Being off the way to the gate matters more the nearer it is.
    const miss = distance(v, to) * Math.min(TUNING.aceGateMost, TUNING.aceGateSoon / time);
    const effort = miss + (by === 'dodge' ? 0 : thrift * change) - bonus;
    if (effort >= least) return;
    const until = by === 'thrust' ? pushedHit(s, v, ahead) : straightHit(s, v, ahead);
    const danger = until < TUNING.aceSight ? TUNING.aceFear / (TUNING.aceHaste + until) : 0;
    const cost = effort + danger;
    if (cost < least) {
      least = cost;
      best = v;
      means = by;
      stick = held;
    }
  };
  // It sticks to its plan unless another is clearly better.
  consider(goal, TUNING.aceLoyalty);
  consider(now, 0);
  consider(to, 0);
  if (dodges && s.dodgeReady === 1 && !s.dodgeWasDown) {
    const { up, right, tuning } = s;
    for (const { x, y } of DIRECTIONS) {
      // In the ship's frame (x, y) is the stick, in the screen's it is the way across the leg.
      const isShip = tuning.dodgeFrame === 'ship';
      const wayX = isShip ? x * right[0] + y * up[0] : x;
      const wayY = isShip ? x * right[1] + y * up[1] : y;
      const after = dodged(s.vx, s.vy, wayX, wayY, tuning);
      consider(after, -TUNING.aceDodgePrice, 'dodge', { yaw: x, pitch: y, dirX: x, dirY: y });
    }
  }
  // A boost goes where the nose already points, and at once.
  if (s.boostCharges >= 1 && !s.boostWasDown) {
    const { boostSide } = s.tuning;
    const [x, y] = s.nose;
    consider({ x: s.vx + boostSide * x, y: s.vy + boostSide * y }, -TUNING.aceBoostPrice, 'boost');
  }
  for (const wisp of wisps) {
    const until = (wisp.z - s.z) / s.vz;
    consider({ x: (wisp.x - s.x) / until, y: (wisp.y - s.y) / until }, thirst * TUNING.aceWisp);
  }
  for (const change of TUNING.aceChanges) {
    for (const { x, y } of DIRECTIONS) {
      consider({ x: s.vx + change * x, y: s.vy + change * y }, 0);
      consider({ x: to.x + change * x, y: to.y + change * y }, 0);
    }
  }
  return { goal: best, means, stick };
}

/** Roughly how long the ship takes to point its nose along the push that leads to `goal`. */
function turnSeconds(s: Flight, goal: Side): number {
  const x = goal.x - s.vx;
  const y = goal.y - s.vy;
  const ahead = (x * s.nose[0] + y * s.nose[1]) / (Math.sqrt(x * x + y * y) || 1);
  if (ahead > TUNING.aligned) return 0;
  // A quarter turn for each unit that the cosine is short of one.
  return TUNING.aceTurn + ((1 - ahead) * (PI / 2)) / (s.tuning.turnRate * s.tuning.turnScale);
}

function distance(a: Side, b: Side): number {
  const x = a.x - b.x;
  const y = a.y - b.y;
  return Math.sqrt(x * x + y * y);
}

/** Unit steps round a circle, built without trigonometry: each is the one before turned by the same angle. */
const DIRECTIONS: Side[] = (() => {
  // Cosine and sine of 1/16 of a turn.
  const c = Math.sqrt(2 + Math.SQRT2) / 2;
  const n = Math.sqrt(2 - Math.SQRT2) / 2;
  const all: Side[] = [];
  let x = 1;
  let y = 0;
  for (let i = 0; i < TUNING.aceDirections; i++) {
    all.push({ x, y });
    [x, y] = [x * c - y * n, x * n + y * c];
  }
  return all;
})();

/** The rocks that the ship can meet within `sight` seconds, whatever its side velocity. */
function rocksAhead(s: Flight, sight: number, room: number): number[] {
  const near: number[] = [];
  s.leg.rocks.forEach(({ z, radius }, i) => {
    const reach = radius + SHIP_RADIUS_CU + room;
    if (z > s.z - reach && z < s.z + s.vz * sight + reach && s.rockHit[i] === 0) near.push(i);
  });
  return near;
}

/** A straight stretch of the way ahead: flown from `from` to `to` seconds from now, starting at (x, y). */
interface Stretch {
  x: number;
  y: number;
  vx: number;
  vy: number;
  from: number;
  to: number;
}

/** When the ship meets a rock if it has the side velocity `v` at once. */
function straightHit(s: Flight, v: Side, among: number[]): number {
  const way = { x: s.x, y: s.y, vx: v.x, vy: v.y, from: 0, to: TUNING.aceSight };
  return nextHit(s, way, TUNING.aceRoom, among).time;
}

/**
 * When it meets one if it turns and pushes until it has the side velocity `v`: on as it goes now while it
 * turns, then a bend, taken as short straight stretches, then the new way.
 */
function pushedHit(s: Flight, v: Side, among: number[]): number {
  const change = distance(v, { x: s.vx, y: s.vy });
  if (change === 0) return straightHit(s, v, among);
  const turned = turnSeconds(s, v);
  const pushed = turned + change / s.tuning.thrustSide;
  const way: Stretch = { x: s.x, y: s.y, vx: s.vx, vy: s.vy, from: 0, to: turned };
  const goOn = (vx: number, vy: number, to: number) => {
    way.x += way.vx * (way.to - way.from);
    way.y += way.vy * (way.to - way.from);
    way.vx = vx;
    way.vy = vy;
    way.from = way.to;
    way.to = to;
  };
  // There is no time to keep the full distance until the ship is on its new way.
  let hit = nextHit(s, way, TUNING.aceClose, among);
  if (hit.rock >= 0) return hit.time;
  const pieces = Math.ceil((pushed - turned) / TUNING.aceBend);
  for (let i = 1; i <= pieces; i++) {
    const share = (i - 0.5) / pieces;
    const until = turned + ((pushed - turned) * i) / pieces;
    goOn(lerp(s.vx, v.x, share), lerp(s.vy, v.y, share), until);
    hit = nextHit(s, way, TUNING.aceClose, among);
    if (hit.rock >= 0) return hit.time;
  }
  goOn(v.x, v.y, Math.max(pushed, TUNING.aceSight));
  return nextHit(s, way, TUNING.aceRoom, among).time;
}

/** The first rock the ship meets on a stretch, and when. */
function nextHit(
  s: Flight,
  { x, y, vx, vy, from, to }: Stretch,
  room: number,
  among = rocksAhead(s, to, room),
): { rock: number; time: number } {
  const { rocks } = s.leg;
  // Rocks drift by the course clock.
  const hurry = pace(s.w);
  const clock = s.t + hurry * from;
  const z = s.z + s.vz * from;
  let rock = -1;
  let time = to;
  for (const i of among) {
    const r = rocks[i]!;
    const reach = r.radius + SHIP_RADIUS_CU + room;
    const az = z - r.z;
    const ax = x - r.x - r.vx * clock;
    const ay = y - r.y - r.vy * clock;
    const dx = vx - r.vx * hurry;
    const dy = vy - r.vy * hurry;
    const a = dx * dx + dy * dy + s.vz * s.vz;
    const b = ax * dx + ay * dy + az * s.vz;
    const c = ax * ax + ay * ay + az * az - reach * reach;
    const root = b * b - a * c;
    // Moving away already, even from inside the room it likes to leave, is no worry.
    if (root <= 0 || b >= 0) continue;
    const t = from + Math.max(0, (-b - Math.sqrt(root)) / a);
    if (t < time) {
      time = t;
      rock = i;
    }
  }
  return { rock, time };
}

function awayFrom(s: Flight, rock: number): Side {
  const r = s.leg.rocks[rock]!;
  const t = Math.max(0, (r.z - s.z) / s.vz);
  const meeting = s.t + t * pace(s.w);
  const x = s.x + s.vx * t - r.x - r.vx * meeting;
  const y = s.y + s.vy * t - r.y - r.vy * meeting;
  return x === 0 && y === 0 ? { x: 1, y: 0 } : { x, y };
}

/** Turns the nose square to the leg along (x, y), and thrusts once it points there. */
function push(s: Flight, x: number, y: number): FlightInput {
  const inv = 1 / (Math.sqrt(x * x + y * y) || 1);
  const { nose, up, right } = s;
  const ux = x * inv;
  const uy = y * inv;
  const ahead = ux * nose[0] + uy * nose[1];
  const above = ux * up[0] + uy * up[1];
  const beside = ux * right[0] + uy * right[1];
  // Straight behind there is no nearest way round, so take the pitch.
  const isBehind = ahead < 0 && above * above + beside * beside < 0.01;
  const reach = ahead < 0 ? 1 / Math.max(0.05, Math.sqrt(above * above + beside * beside)) : 1;
  return {
    engine: 'rocket',
    pitch: isBehind ? 1 : TUNING.aim * above * reach - TUNING.damp * s.pitchRate,
    yaw: isBehind ? 0 : TUNING.aim * beside * reach - TUNING.damp * s.yawRate,
    roll: 0,
    thrust: ahead > TUNING.aligned,
    boost: false,
    dodge: false,
    dirX: ux,
    dirY: uy,
  };
}
