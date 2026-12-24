import { SHIP_RADIUS_CU } from '@/contracts/units';
import { cos, PI, sin } from '@/core/dmath';
import { derive, makeRng } from '@/core/prng';
import type { lessons, momentum } from '@/sim';
import { makeLighthouse } from './lighthouse';

type Vec = [x: number, y: number, z: number];
type Ring = momentum.FlightGate;
type Leg = momentum.FlightLeg;

/** In cu from where the ship enters, flying along +z. Turns are in degrees from there toward +x. */
const TUNING = {
  stop: { ahead: 600, radius: 80, rest: 30, limit: 25 },
  push: { ahead: 500, aside: 300, radius: 100, entry: 160, limit: 15 },
  /** The quarter turn begins at `at`, on a line of `line` cu, and the gate stands so far past the end of the turn. */
  swing: { entry: 260, at: 300, line: 120, past: 230, back: 340, radius: 120, limit: 12 },
  weave: { entry: 260, first: 450, apart: 650, turn: 60, radius: 120, limit: 40 },
  dodge: { entry: 200, rock: { at: 600, aside: 0, radius: 60 }, gate: 950, radius: 160, limit: 12 },
  break: {
    entry: 160,
    rock: { at: 480, aside: 24, radius: 26 },
    gate: 780,
    radius: 140,
    limit: 12,
  },
  /** The corner is `corner` cu ahead, and the gate stands `after` cu behind it. */
  stall: { entry: 450, at: 250, corner: 660, turn: 60, after: 480, radius: 130, limit: 15 },
  glide: {
    entry: 160,
    hull: { below: 90, from: 150, length: 1200, width: 260 },
    gate: { past: 160, over: 25, radius: 50 },
    limit: 25,
  },
  /** The gate stands so far outside the skin of the river. */
  leave: {
    river: { radius: 140, flow: 110, gas: { drag: 2, pull: 300, fuel: 2, edge: 70 } },
    ahead: 760,
    outside: 400,
    radius: 120,
    limit: 25,
  },
  /**
   * The whirlpool holds a slow ship and is far wider than the Lighthouse's thin gas. The ship enters it at shares of its `outer` radius: `out` from the
   * star, and `before` it. The gate is seen from the star, cu. It stands to the side, where a beginner sees it, and not
   * beyond the star as the Lighthouse's own.
   */
  charge: {
    entry: 160,
    light: { at: 300, rate: 0.72 },
    pool: {
      outer: 860,
      /** At the speed of an orbit, and slowly inward as far as the shelf, where the pull is half an engine. */
      rounds: [
        { at: 300, round: 168, inward: -20 },
        { at: 376, round: 150, inward: 0 },
        { at: 420, round: 142, inward: 25 },
        { at: 600, round: 119, inward: 25 },
        { at: 860, round: 99, inward: 25 },
      ],
      gas: { drag: 0.7, pull: 220, fuel: 2, edge: 30 },
    },
    out: 0.75,
    before: 0.55,
    gate: { at: [861, 336, 210] as Vec, normal: [0.9264, 0.3625, 0.1007] as Vec, radius: 160 },
    limit: 45,
  },
  /** Rocks beside the way, for the speed to be seen. None comes nearer to the way than `off`, from its surface. */
  rocks: { count: 46, off: 260, out: [300, 620], radius: [14, 52], apart: 40, tries: 20 },
  /** Room round everything before the current carries a ship back in, cu. */
  room: 900,
};

/** What the words can name between braces: a way of turning the nose or holding a side, or a button. */
export const HANDS = ['nose', 'side', 'right', 'thrust', 'sling', 'dodge'] as const;
export type Hand = (typeof HANDS)[number];

export type LessonId =
  'stop' | 'drift' | 'sling' | 'weave' | 'dodge' | 'stall' | 'glide' | 'river' | 'light';

/** A flight of a lesson, and what is said about it. */
export interface LessonFlight extends lessons.LessonTask {
  /**
   * All the words on the screen while it is flown, twelve at most. A name in braces is one of `HANDS`: there the page
   * shows the keys or buttons as they are on what the player holds.
   */
  words: string;
  /** What to say after a miss. */
  hints: Partial<Record<lessons.Miss, string>>;
}

export interface Lesson {
  id: LessonId;
  name: string;
  /** One after another. A lesson is passed with the last. */
  flights: readonly LessonFlight[];
  /** Its marks are for a sure hand and not for time. */
  isByTries: boolean;
  /** The mark for where the nose has to go is drawn. This lesson is the only place that has it. */
  hasPushMark: boolean;
}

/** Goes up with any change to one of the maps. */
export const LESSONS_VERSION = 1;

const still = { vx: 0, vy: 0, vz: 0 };
const aim = (degrees: number): Vec => [sin((degrees * PI) / 180), 0, cos((degrees * PI) / 180)];
const on = ([x, y, z]: Vec, [a, b, c]: Vec, far: number): Vec => [
  x + a * far,
  y + b * far,
  z + c * far,
];
const ring = ([x, y, z]: Vec, radius: number, normal: Vec): Ring => ({ x, y, z, radius, normal });

interface Parts extends Partial<Leg> {
  /** Extra corners of the way between the gates. */
  via?: Vec[];
}

/** A small map round a way through its gates. Nothing on it can wreck a ship. */
function mapOf(
  end: Ring & { rest?: number },
  { via = [], gates = [], rocks = [], ...more }: Parts,
): Leg {
  const { room } = TUNING;
  const stops: Vec[] = [[0, 0, 0], ...via, ...[...gates, end].map(({ x, y, z }): Vec => [x, y, z])];
  const span = (axis: 0 | 1 | 2): [number, number] => {
    const all = stops.map((p) => p[axis]);
    return [Math.min(...all) - room, Math.max(...all) + room];
  };
  return {
    seed: 0,
    length: Math.max(...stops.map((p) => p[2])),
    isSafe: true,
    bounds: { x: span(0), y: span(1), z: span(2) },
    gates,
    destination: { ...end, name: '' },
    rocks: [...rocks, ...scatter(stops)],
    wisps: [],
    orbs: [],
    ...more,
  };
}

/** Rocks round a way, all of them well off it. */
function scatter(stops: Vec[]): momentum.FlightRock[] {
  const { count, off, out, radius: size, apart, tries } = TUNING.rocks;
  const rng = makeRng(derive(stops.length, 'momentum-lesson'));
  const placed: momentum.FlightRock[] = [];
  const isFree = (at: Vec, radius: number): boolean =>
    placed.every((r) => far(at, [r.x, r.y, r.z]) > radius + r.radius + apart) &&
    stops.slice(1).every((to, i) => fromLine(at, stops[i]!, to) > radius + SHIP_RADIUS_CU + off);
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < tries; k++) {
      const radius = rng.range(size[0]!, size[1]!);
      const leg = rng.int(1, stops.length - 1);
      const [a, b] = [stops[leg - 1]!, stops[leg]!];
      const share = rng.range(0, 1);
      const reach = out[1]!;
      const at: Vec = [0, 1, 2].map(
        (axis) => a[axis]! + (b[axis]! - a[axis]!) * share + rng.range(-reach, reach),
      ) as Vec;
      if (!isFree(at, radius)) continue;
      placed.push({ x: at[0], y: at[1], z: at[2], radius, ...still });
      break;
    }
  }
  return placed;
}

const far = (a: Vec, b: Vec): number => {
  const [x, y, z] = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  return Math.sqrt(x * x + y * y + z * z);
};
function fromLine(p: Vec, a: Vec, b: Vec): number {
  const way: Vec = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const long = way[0] * way[0] + way[1] * way[1] + way[2] * way[2];
  const along = (p[0] - a[0]) * way[0] + (p[1] - a[1]) * way[1] + (p[2] - a[2]) * way[2];
  const share = long > 0 ? Math.min(1, Math.max(0, along / long)) : 0;
  return far(p, on(a, way, share));
}

function stopTask(): lessons.LessonTask {
  const { ahead, radius, rest, limit } = TUNING.stop;
  const end = { ...ring([0, 0, ahead], radius, [0, 0, 1]), rest };
  return { move: 'stop', limit, endsOn: [], leg: mapOf(end, { entrySpeed: 0 }) };
}

function pushTask(): lessons.LessonTask {
  const { ahead, aside, radius, entry, limit } = TUNING.push;
  const end = ring([aside, 0, ahead], radius, [0, 0, 1]);
  return { move: 'push', limit, endsOn: ['past'], leg: mapOf(end, { entrySpeed: entry }) };
}

/** Round to the right: a quarter, or a half that ends on the way back. */
function swingTask(isHalf: boolean): lessons.LessonTask {
  const { entry, at, line, past, back, radius, limit } = TUNING.swing;
  const out: Vec = isHalf ? [2 * line, 0, at] : [line, 0, at + line];
  const way: Vec = isHalf ? [0, 0, -1] : [1, 0, 0];
  const end = ring(on(out, way, isHalf ? back : past), radius, way);
  const wisps = [0.25, 0.5, 0.75, 1].map((share) => {
    const [x, , z] = aim(-90 + share * (isHalf ? 180 : 90));
    return { x: line + x * line, y: 0, z: at + z * line };
  });
  const leg = mapOf(end, { entrySpeed: entry, wisps, via: [[0, 0, at], out] });
  return { move: 'swing', limit, needs: 'sling', endsOn: ['past'], at, leg };
}

function weaveTask(): lessons.LessonTask {
  const { entry, first, apart, turn, radius, limit } = TUNING.weave;
  // Each ring faces halfway between its way in and its way out.
  const a: Vec = [0, 0, first];
  const b = on(a, aim(turn), apart);
  const c = on(b, aim(0), apart);
  const gates = [ring(a, radius, aim(turn / 2)), ring(b, radius, aim(turn / 2))];
  const leg = mapOf(ring(c, radius, aim(0)), { entrySpeed: entry, gates });
  return { move: 'weave', limit, needs: 'sling', endsOn: [], leg };
}

function rockTask(move: 'dodge' | 'break'): lessons.LessonTask {
  const { entry, rock, gate, radius, limit } = TUNING[move];
  const rocks = [{ x: rock.aside, y: 0, z: rock.at, radius: rock.radius, ...still }];
  const leg = mapOf(ring([0, 0, gate], radius, [0, 0, 1]), { entrySpeed: entry, rocks });
  return { move, limit, needs: move, endsOn: ['past', 'hit'], leg };
}

function stallTask(): lessons.LessonTask {
  const { entry, at, corner, turn, after, radius, limit } = TUNING.stall;
  const way = aim(turn);
  const end = ring(on([0, 0, corner], way, after), radius, way);
  const leg = mapOf(end, { entrySpeed: entry, via: [[0, 0, corner]] });
  return { move: 'stall', limit, needs: 'stall', endsOn: ['past'], at, leg };
}

function glideTask(): lessons.LessonTask {
  const { entry, hull, gate, limit } = TUNING.glide;
  const y = -hull.below;
  const end = hull.from + hull.length;
  const surface: momentum.FlightSurface = {
    ...{ x: 0, y, z: hull.from + hull.length / 2 },
    ...{ normal: [0, 1, 0], along: [0, 0, 1], length: hull.length, width: hull.width },
  };
  const leg = mapOf(ring([0, y + gate.over, end + gate.past], gate.radius, [0, 0, 1]), {
    entrySpeed: entry,
    surfaces: [surface],
    via: [[0, y, end]],
  });
  return { move: 'glide', limit, needs: 'glide', endsOn: ['past', 'hit'], leg };
}

function leaveTask(): lessons.LessonTask {
  const { river, ahead, outside, radius, limit } = TUNING.leave;
  const { radius: wide, flow, gas } = river;
  const line = [-TUNING.room, ahead + 2 * TUNING.room].map((z) => ({ x: 0, y: 0, z }));
  const end = ring([wide + outside, 0, ahead], radius, [1, 0, 0]);
  const mist = [{ ...gas, tube: { line, radius: wide }, flow: [flow, flow] }];
  const leg = mapOf(end, { entrySpeed: flow, mist, via: [[0, 0, ahead]] });
  return { move: 'leave', limit, endsOn: ['past'], leg };
}

/** The star of the Lighthouse with its whirlpool, and a gate of its own a little way out. The gate and the gas are the lesson's own. */
function chargeTask(): lessons.LessonTask {
  const { entry, light, pool, out, before, gate, limit } = TUNING.charge;
  const map = makeLighthouse();
  const star = map.gates[0]!;
  const disc = map.mist!.find((m) => m.disc)!.disc!;
  const { outer } = pool;
  const { normal: n } = disc;
  // In the plane of the whirlpool, on the side where it goes along +z.
  const flat = Math.sqrt(n[0] * n[0] + n[1] * n[1]);
  const start: Vec = [
    star.x - (n[1] / flat) * out * outer,
    star.y + (n[0] / flat) * out * outer,
    star.z - before * outer,
  ];
  const move = <T extends momentum.FlightPickup>(p: T): T => ({
    ...p,
    x: p.x - start[0],
    y: p.y - start[1],
    z: p.z - start[2],
  });
  const middle = move(star);
  const { destination } = map;
  const [x, y, z] = gate.at;
  const end = {
    ...destination,
    ...{ x: middle.x + x, y: middle.y + y, z: middle.z + z },
    ...{ normal: gate.normal, radius: gate.radius },
  };
  const leg = mapOf(end, {
    entrySpeed: entry,
    gates: [{ ...middle, light: { ...light } }],
    rocks: [{ ...move(map.rocks[map.landmark.rock]!) }],
    mist: [
      { ...pool.gas, disc: { ...move(disc), outer, rounds: pool.rounds.map((r) => ({ ...r })) } },
    ],
    pulls: map.pulls!.map(move),
  });
  return {
    move: 'charge',
    limit,
    endsOn: [],
    leg: { ...leg, landmark: { ...move(map.landmark), rock: 0 } } as Leg,
  };
}
/** What is said about each flight. */
const says = {
  stop: {
    words: 'Fly to the ring. Turn round {nose} and push {thrust} to stop inside it.',
    hints: { time: 'Only your own push slows you. Turn round sooner.' },
  },
  push: {
    words: 'You keep drifting. Point {nose} at the mark, past the gate, and push {thrust}.',
    hints: { past: 'Do not point at the gate. Point at the mark beyond it.' },
  },
  quarter: {
    words: 'Point {nose} at the gate. Hold the sling {sling}. Let go flying at it.',
    hints: {
      past: 'Let go when the ship flies at the gate, not before.',
      time: 'Hold the sling to swing round to the gate.',
      move: 'You are through. Now do it with the sling.',
    },
  },
  half: {
    words: 'The gate is behind you. Swing {sling} half way round.',
    hints: {
      past: 'Hold on until the ship flies at the gate.',
      time: 'Hold the sling to swing round to the gate.',
      move: 'You are through. Now do it with the sling.',
    },
  },
  weave: {
    words: 'Swing {sling} after each gate. Let go when you fly at the next.',
    hints: {
      time: 'Throw the sling right after a gate.',
      move: 'You are through. Now do it with the sling.',
    },
  },
  dodge: {
    words: 'Rock ahead! Hold a side {side} and press dodge {dodge}.',
    hints: {
      hit: 'Dodge sooner.',
      past: 'After the dodge, push back toward the gate.',
      move: 'You are through. Now do it with a dodge.',
    },
  },
  break: {
    words: 'Just before the small rock, hold right {right} and dodge {dodge} into it.',
    hints: {
      hit: 'A little sooner: dodge just before you touch it.',
      past: 'After the dodge, push back toward the gate.',
      move: 'The rock is whole. Dodge later, and into it.',
    },
  },
  stall: {
    words: 'Too fast for this corner! Press dodge {dodge}, holding no direction.',
    hints: {
      past: 'Stall sooner, then push toward the gate.',
      time: 'Stall, then push toward the gate.',
      move: 'You are through. Now do it with a stall.',
    },
  },
  glide: {
    words: 'Sink {nose} onto the hull, belly first, slower than 40.',
    hints: {
      hit: 'Too fast. Lift the nose and push to sink slower.',
      past: 'Come down on the hull first, then ride off its end.',
      time: 'Dip the nose and push a little to sink.',
      move: 'You are through. Now glide on the hull first.',
    },
  },
  leave: {
    words: 'The gas carries you. Point {nose} straight across it and push {thrust}.',
    hints: {
      past: 'Point straight out of the gas, not at the gate.',
      time: 'Point straight out of the gas and keep pushing.',
    },
  },
  charge: {
    words: 'Push {thrust} to circle the star. Its light opens the gate.',
    hints: { time: 'Closer is brighter. Circle until the gate opens.' },
  },
} satisfies Record<string, Pick<LessonFlight, 'words' | 'hints'>>;

/** The nine, in the order they are flown. */
export function makeLessons(): Lesson[] {
  const lesson = (
    id: LessonId,
    name: string,
    flights: LessonFlight[],
    { isByTries = false, hasPushMark = false } = {},
  ): Lesson => ({ id, name, flights, isByTries, hasPushMark });
  const byTries = { isByTries: true };
  return [
    lesson('stop', 'Push and stop', [{ ...stopTask(), ...says.stop }], byTries),
    lesson('drift', 'Against the drift', [{ ...pushTask(), ...says.push }], { hasPushMark: true }),
    lesson('sling', 'The sling', [
      { ...swingTask(false), ...says.quarter },
      { ...swingTask(true), ...says.half },
    ]),
    lesson('weave', 'Sling and let go', [{ ...weaveTask(), ...says.weave }]),
    lesson(
      'dodge',
      'The dodge',
      [
        { ...rockTask('dodge'), ...says.dodge },
        { ...rockTask('break'), ...says.break },
      ],
      byTries,
    ),
    lesson('stall', 'The stall', [{ ...stallTask(), ...says.stall }]),
    lesson('glide', 'The glide', [{ ...glideTask(), ...says.glide }], byTries),
    lesson('river', 'Out of the gas', [{ ...leaveTask(), ...says.leave }]),
    lesson('light', 'Light', [{ ...chargeTask(), ...says.charge }]),
  ];
}
