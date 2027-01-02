import { Matrix4, Vector3 } from 'three';
import { derive, makeRng } from '@/core/prng';
import { THROWN } from './debris';
import {
  BEAM_WAY,
  CHAIN_BLASTS,
  CUT,
  cutPoint,
  cutTime,
  fireAt,
  HIS_PUFFS,
  PROPOSED,
  pieceOf,
  piecePose,
  SHIELD_HIT,
  TANK,
  WHEN,
} from './script';

/** Every flame, puff, spray of sparks and ball of fire of the scene, with its place and time, made once. */

/**
 * `real`: gas and flame shoot straight out of the holes. `film`: great balls of rolling fire outside. `mix`: as real,
 * until the fuel goes up in one great ball of fire.
 */
export type Style = 'real' | 'film' | 'mix';

/** Gas or flame that shoots out of a hole. */
export interface Jet {
  at: Vector3;
  way: Vector3;
  from: number;
  life: number;
  /** Which of the thrown pieces it burns on, or his ship: `at` and `way` are then as that piece has them. */
  ride?: number | 'his';
  long: number;
  /** Half width at the hole, and how much wider for each unit of length. */
  mouth: number;
  spread: number;
  /** 0 pale gas and ice, 1 flame. */
  hot: number;
  dense: number;
  piece: number;
  seed: number;
}
/** A recorded ball of fire. */
export interface Ball {
  at: Vector3;
  /** How it moves off, units a second. */
  go: Vector3;
  from: number;
  /** How long its film runs, and how large it is at its end. */
  life: number;
  /** How much of the film is left out at its start, 0 to 1. */
  skip?: number;
  size: number;
  turn: number;
  bright: number;
  piece: number;
  style: 'real' | 'film' | 'both';
  /** It is drawn out into streaks from the start, away from where it burst. */
  isTorn?: boolean;
}
/** Whether a ball of fire belongs to a look. */
export const isShown = (b: Ball, style: Style): boolean =>
  b.style === 'both' ||
  b.style === (style === 'mix' ? (b.from >= WHEN.blast ? 'film' : 'real') : style);
export interface BallNow {
  b: Ball;
  at: Vector3;
  /** How much of its film has run, 0 to 1. */
  k: number;
  far: number;
  /** One in three keeps its curls while the others are drawn out into streaks. */
  isCurl: boolean;
}
/**
 * The balls that burn at a time, the farthest first. `isSteady`: each keeps its place in that order and its curls for as
 * long as it burns. Without it, as in the older film, both can change from one picture to the next, which flickers.
 */
export function ballsNow(
  balls: readonly Ball[],
  t: number,
  how: { style: Style; eye: Vector3; isSteady: boolean; place: (b: Ball) => Vector3 },
): BallNow[] {
  const { style, eye, isSteady, place } = how;
  const now: (BallNow & { n: number })[] = [];
  for (const [n, b] of balls.entries()) {
    const age = t - b.from;
    if (age <= 0 || age >= b.life || !isShown(b, style)) continue;
    const at = place(b).addScaledVector(b.go, age);
    const skip = b.skip ?? 0;
    const far = (isSteady ? b.at : at).distanceToSquared(eye);
    now.push({ b, n, at, k: skip + (1 - skip) * (age / b.life), far, isCurl: false });
  }
  now.sort((x, y) => y.far - x.far);
  for (const [i, x] of now.entries()) x.isCurl = (isSteady ? x.n : i) % 3 === 1;
  return now;
}
/** Sparks (hot), ice (0) or scrap that glows a little. */
export interface Spray {
  at: Vector3;
  way: Vector3;
  from: number;
  /** Over how long they leave. */
  during: number;
  many: number;
  /** 0 a line, 1 half a ball, 2 all round. */
  wide: number;
  speed: readonly [number, number];
  life: readonly [number, number];
  size: number;
  hot: number;
  piece: number;
  /** Most of them leave in so many bundles, each with its own way, width and speed. 0: evenly. */
  rays?: number;
}

/** With no air to hold it together a flame is narrow at the tear, spreads at once, and is soon gone. */
const VACUUM = { mouth: 0.55, spread: 2.5, life: 0.42, long: 0.85 };
/** Air leaves a small hole deep in the wound as a wide fan, about 65 degrees, and one soon sees through it. */
const AIR = { mouth: 0.4, spread: 0.64, deep: 0.45, dense: 3 } as const;
/** The fuel goes up: how fast its fire flies apart, how large it grows, and how soon it is gone. */
const FIREBALL = {
  many: 34,
  /** Slow, because it is large. */
  speed: [3, 11],
  size: [32, 56],
  life: [2.1, 2.9],
  /** What goes up first burns longer by this much. */
  longer: 0.8,
  bright: 2.1,
  /** The first of it goes up along the ship, not as one round ball: about so far to both sides. */
  along: 5.5,
  /** It eats its way from the stern to the bow in so many seconds. */
  takes: 1.5,
} as const;
/** The blasts that run through the right side before it: how much fire and how many sparks for each. */
const LINK = { balls: 4, size: 8.5, life: [1, 1.7], bright: 1.5, sparks: 420, skip: 0.17 } as const;
/** Where the last of the blasts goes off. */
const BOW = CHAIN_BLASTS[CHAIN_BLASTS.length - 1]!.at;
/** The drops from the place that the beam is at: how many times it moves on, more at first, and how many drops a second. */
const HIT = { many: 26, dense: 1.3, each: 1500 } as const;
/** Dust and scraps that ride on the shell of light. */
const SHELL = { many: 2600, speed: [19, 25], life: [2.6, 4.2], size: 0.03 } as const;
/** The second burst inside the first, and the smoke that hides the far side of the ship until it has come apart. */
const SECOND = { many: 8, speed: [6, 20], size: [22, 40], life: [1.1, 1.8], bright: 3.2 } as const;
const SMOKE = {
  many: 26,
  size: [12, 24],
  speed: [5, 15],
  apart: 0.6,
  life: [1.7, 2.8],
  bright: 0.12,
} as const;
/**
 * Burning wreckage that is thrown far out. The gas flies along with it, so it leaves no trail: a short fan of fire
 * stands on its torn end and turns with it.
 */
const TORCH = {
  many: THROWN,
  starts: [0.1, 0.5],
  life: [2, 4],
  long: [4, 8.5],
  mouth: [0.3, 0.6],
  spread: [0.4, 0.6],
  dense: [3, 5],
} as const;
interface Burning {
  at: [number, number, number];
  way: [number, number, number];
  piece: number;
  /** Seconds after the blast. */
  after: number;
  long: number;
}
/** Fire on the torn ends of the great pieces: where on the ship, which way, and how long. */
const GREAT: readonly Burning[] = [
  { at: [0, 0.3, -6.2], way: [0.3, 0.5, 1], piece: 0, after: 1.3, long: 9 },
  { at: [0.2, 0.4, 8], way: [-0.4, 0.6, -1], piece: 2, after: 1.2, long: 10 },
  { at: [4, 0.6, -2], way: [0.6, 1, 0.3], piece: 4, after: 1, long: 8 },
];
/** What is left in the halves goes up later: where, when after the blast, and how large. */
const LATER = [
  { at: [0.4, 0.5, -6.6], after: 2.7, size: 11 },
  { at: [-0.6, 0.2, 8.6], after: 3.4, size: 8 },
  { at: [0.8, 0.6, -9.5], after: 4.3, size: 6.5 },
] as const;
/** How many bundles the sparks of the great blasts leave in. */
const RAYS = 34;
/** Frozen air over the wound: at how many places along it, and for each how much and how slow. */
const FROST = {
  along: 16,
  each: 220,
  during: 9,
  speed: [0.25, 1.9],
  life: [5, 13],
  size: 0.011,
} as const;
/** What hangs about the wreck afterwards. */
const WRECK = {
  ice: { many: 3000, speed: [3, 15], life: [9, 22], size: 0.028 },
  scrap: { many: 800, speed: [4, 20], life: [1.6, 4], size: 0.022 },
} as const;
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
/** When we look at the burning ship from outside: from, to, and how many flames break out in that time. */
const FLAMES = [
  [WHEN.sweepEnd + 0.2, WHEN.rightOut + 1, 34],
  [WHEN.spread - 2.5, WHEN.spreadEnd, 22],
  [WHEN.launch - 2, WHEN.last + 3.5, 42],
] as const;

/** Something tears open in the burning hull: at how many places of a slit, how far apart, and how many sparks. */
const SLIT = { tears: 4, apart: 0.045, sparks: 170 } as const;
/** What bursts out of each room as the beam opens it. */
const ROOM = {
  life: 1.7,
  long: [9, 15],
  mouth: 0.55,
  spread: 0.17,
  dense: 2.4,
  scrap: 420,
} as const;

/** The pushes of fire out of each room: seconds after the first, and how strong. */
const SHEETS = [
  [0, 1],
  [0.31, 0.7],
  [0.74, 0.45],
] as const;

/** Where the beam comes out again: through the bottom of the middle hull, between the two others. */
const KEEL = -1.15;
export function exitPoint(u: number): Vector3 {
  const p = cutPoint(u);
  return p.addScaledVector(BEAM_WAY, (KEEL - p.y) / BEAM_WAY.y);
}

export function bursts(): { jets: Jet[]; balls: Ball[]; sprays: Spray[] } {
  const rng = makeRng(derive(0, 'attack-bursts'));
  const jets: Jet[] = [];
  const balls: Ball[] = [];
  const sprays: Spray[] = [];
  const some = (k: number) => v(rng.normal(), rng.normal(), rng.normal()).multiplyScalar(k);
  const piece = (p: Vector3) => pieceOf(p.x, p.y, p.z, 0.5);
  const jet = (j: Omit<Jet, 'piece' | 'seed'> & { piece?: number }) => {
    const isAir = PROPOSED.space && j.hot === 0 && j.ride === undefined;
    const hot =
      j.hot > 0.5 ? VACUUM : { mouth: isAir ? AIR.mouth : 1, spread: 1, life: 1, long: 1 };
    jets.push({
      ...{ piece: piece(j.at), seed: rng.float() * 50, ...j, way: j.way.clone().normalize() },
      ...{ mouth: j.mouth * hot.mouth, spread: isAir ? AIR.spread : j.spread * hot.spread },
      ...(isAir && {
        at: j.at.clone().addScaledVector(j.way.clone().normalize(), -AIR.deep),
        dense: j.dense * AIR.dense,
      }),
      ...{ life: j.life * hot.life, long: j.long * hot.long },
    });
  };
  const spray = (s: Omit<Spray, 'piece'> & { piece?: number }) =>
    sprays.push({ piece: -1, ...s, way: s.way.clone().normalize() });
  const ball = (b: Partial<Ball> & Pick<Ball, 'at' | 'from' | 'size'>) =>
    balls.push({
      ...{ go: v(0, 0, 0), life: 2.4, turn: rng.float() * 6.3, bright: 1 },
      ...{ piece: piece(b.at), style: 'both', ...b },
    });
  const back = BEAM_WAY.clone().negate();

  // The shield throws the beam's light back.
  for (const [from, to] of [
    [WHEN.warn, WHEN.warnEnd],
    [WHEN.beam, WHEN.pierce],
  ] as const)
    spray({
      at: SHIELD_HIT,
      way: back,
      from,
      during: to - from,
      many: 420,
      wide: 1,
      speed: [4, 22],
      life: [0.2, 0.8],
      size: 0.035,
      hot: 1,
    });

  // The beam breaks in, and out on the far side.
  const [into, out] = [cutPoint(0), exitPoint(0)];
  jet({
    at: into,
    way: v(0.5, 0.9, 0.3),
    from: WHEN.pierce,
    life: 1.3,
    long: 9,
    mouth: 0.25,
    spread: 0.32,
    hot: 1,
    dense: 1.6,
  });
  jet({
    at: out,
    way: BEAM_WAY,
    from: WHEN.pierce + 0.1,
    life: 1.2,
    long: 13,
    mouth: 0.4,
    spread: 0.3,
    hot: 1,
    dense: 1.8,
  });
  jet({
    at: into,
    way: v(0.25, 1, 0.2),
    from: WHEN.pierce + 0.35,
    life: 3.4,
    long: 12,
    mouth: 0.3,
    spread: 0.2,
    hot: 0,
    dense: 1.1,
  });
  jet({
    at: out,
    way: v(-0.25, -1, -0.2),
    from: WHEN.pierce + 0.35,
    life: 3.6,
    long: 15,
    mouth: 0.35,
    spread: 0.2,
    hot: 0,
    dense: 1.2,
  });
  spray({
    at: out,
    way: BEAM_WAY,
    from: WHEN.pierce + 0.05,
    during: 0.7,
    many: 1700,
    wide: 0.42,
    speed: [9, 60],
    life: [0.5, 2.6],
    size: 0.03,
    hot: 1,
  });
  spray({
    at: into,
    way: v(0.4, 1, 0.3),
    from: WHEN.pierce,
    during: 0.6,
    many: 700,
    wide: 0.6,
    speed: [6, 30],
    life: [0.4, 1.8],
    size: 0.028,
    hot: 1,
  });
  spray({
    at: out,
    way: v(-0.25, -1, -0.2),
    from: WHEN.pierce + 0.4,
    during: 3,
    many: 900,
    wide: 0.24,
    speed: [5, 11],
    life: [1.5, 4],
    size: 0.018,
    hot: 0,
  });
  ball({
    at: out.clone().addScaledVector(BEAM_WAY, 1.2),
    go: BEAM_WAY.clone().multiplyScalar(1.6),
    from: WHEN.pierce + 0.05,
    size: 9,
    life: 2,
    style: 'film',
    piece: -1,
  });
  ball({
    at: into.clone().add(v(0.2, 1.2, 0)),
    go: v(0.3, 1.4, 0),
    from: WHEN.pierce,
    size: 7,
    life: 1.8,
    style: 'film',
    piece: -1,
  });

  // Where the beam is in the metal it boils, and throws the melt back in a wide cone, all along its way.
  if (PROPOSED.space)
    for (let i = 0; i < HIT.many; i++) {
      const u = (i / HIT.many) ** HIT.dense;
      const lasts = cutTime(((i + 1) / HIT.many) ** HIT.dense) - cutTime(u);
      spray({
        ...{ at: cutPoint(u), way: back, from: cutTime(u) - 0.02, during: lasts * 1.3 },
        ...{ many: Math.round(HIT.each * lasts), wide: 0.95, hot: 1 },
        ...{ speed: [5, 34], life: [0.35, 1.5], size: 0.034 },
      });
    }

  // As it runs forward it opens room after room. Air first, then what burns inside, until the room is empty.
  const rooms = 11;
  for (let i = 1; i <= rooms; i++) {
    const u = i / rooms - rng.float() * 0.05;
    const [a, b] = [cutPoint(u), exitPoint(u)];
    const t = cutTime(u);
    const up = v(rng.normal() * 0.25 - 0.15, 1, rng.normal() * 0.25);
    const side = v(rng.normal() * 0.2 - 0.1, -1, rng.normal() * 0.25);
    jet({
      at: a,
      way: up,
      from: t + 0.05,
      life: rng.range(1.6, 3),
      long: rng.range(5, 9),
      mouth: 0.22,
      spread: 0.17,
      hot: 0,
      dense: 0.8,
    });
    jet({
      at: b,
      way: side,
      from: t + 0.05,
      life: rng.range(1.8, 3.2),
      long: rng.range(6, 11),
      mouth: 0.24,
      spread: 0.17,
      hot: 0,
      dense: 0.9,
    });
    if (i % 2 === 0 || rng.float() < 0.4)
      jet({
        at: a,
        way: up,
        from: t + rng.range(0.4, 1),
        life: rng.range(2.4, 5),
        long: rng.range(4, 7.5),
        mouth: 0.22,
        spread: 0.13,
        hot: 1,
        dense: 1.5,
      });
    if (i % 2 === 1 || rng.float() < 0.4)
      jet({
        at: b,
        way: side,
        from: t + rng.range(0.3, 1),
        life: rng.range(2.6, 5.4),
        long: rng.range(4.5, 9),
        mouth: 0.26,
        spread: 0.13,
        hot: 1,
        dense: 1.6,
      });
    spray({
      at: a,
      way: up,
      from: t - 0.05,
      during: 0.4,
      many: 170,
      wide: 0.7,
      speed: [3, 20],
      life: [0.4, 1.7],
      size: 0.022,
      hot: 1,
    });
    spray({
      at: b,
      way: side.clone().add(BEAM_WAY),
      from: t - 0.05,
      during: 0.4,
      many: 260,
      wide: 0.5,
      speed: [5, 32],
      life: [0.4, 2],
      size: 0.024,
      hot: 1,
    });
    spray({
      at: b,
      way: side,
      from: t + 0.1,
      during: 2,
      many: 130,
      wide: 0.25,
      speed: [3, 8],
      life: [1.5, 4],
      size: 0.014,
      hot: 0,
    });
    // Room after room bursts: its air and all that stood in it come out in one blow.
    jet({
      ...{ at: a, way: up, from: t + 0.02, life: ROOM.life, long: rng.range(...ROOM.long) },
      ...{ mouth: ROOM.mouth, spread: ROOM.spread, hot: 1, dense: ROOM.dense },
    });
    spray({
      ...{ at: a, way: up, from: t, during: 0.12, many: ROOM.scrap, wide: 0.55, hot: 1 },
      ...{ speed: [4, 26], life: [0.7, 2.6], size: 0.011 },
    });
    // Fire that rolls inside, where there is still air: seen through the cut.
    ball({
      at: a
        .clone()
        .lerp(b, 0.12)
        .add(v(0, -0.2, 0)),
      from: t + 0.1,
      size: rng.range(1.5, 2.3),
      life: rng.range(1.6, 2.6),
      bright: 0.9,
      style: 'real',
    });
    if (i % 2 === 0) {
      ball({
        at: a.clone().add(v(0, 0.9, 0)),
        go: up.clone().multiplyScalar(0.9),
        from: t + 0.1,
        size: rng.range(5.5, 9),
        style: 'film',
      });
      ball({
        at: b.clone().add(v(0, -0.8, 0)),
        go: side.clone().multiplyScalar(1.1),
        from: t + 0.2,
        size: rng.range(6, 9.5),
        style: 'film',
      });
    }
  }

  // While it holds together it burns: flames from the cut whenever we look, and now and then something inside goes.
  for (const [start, end, many] of FLAMES)
    for (let i = 0; i < many; i++) {
      const u = rng.float();
      const isFar = i % 3 === 0;
      const at = isFar ? exitPoint(u) : cutPoint(u);
      const way = v(rng.normal() * 0.25, isFar ? -1 : 1, rng.normal() * 0.25);
      const from = start + (i / many) * (end - start);
      const isBang = i % 5 === 2;
      jet({
        ...{ at, way, from, life: rng.range(2.2, 4.4), long: rng.range(3, 6) },
        ...{ mouth: 0.24, spread: isBang ? 0.18 : 0.14, hot: i % 4 === 3 ? 0 : 1, dense: 1.5 },
      });
      if (!isBang) continue;
      // The metal tears along a slit: sparks leave it on one side, first here, then there, and gas follows them.
      const lean = way.clone().add(v(rng.normal() * 0.7, 0, rng.normal() * 0.7));
      for (let k = 0; k < SLIT.tears; k++) {
        const u1 = Math.min(1, Math.max(0, u + (k - 1) * SLIT.apart * rng.range(0.4, 1.4)));
        const spot = isFar ? exitPoint(u1) : cutPoint(u1);
        const [after, share] = [k * rng.range(0.04, 0.22), rng.range(0.25, 1)];
        const to = lean.clone().add(some(0.3));
        spray({
          ...{ at: spot, way: to, from: from + after, during: rng.range(0.05, 0.3), wide: 0.75 },
          ...{ many: Math.round(SLIT.sparks * share), speed: [0.4, 9 * share], life: [0.3, 1.9] },
          ...{ size: 0.0035, hot: 1, rays: 4 },
        });
        if (k > 1) continue;
        spray({
          ...{ at: spot, way: to, from: from + after, during: 0.1, many: 2, wide: 0.5, hot: 1 },
          ...{ speed: [0.8, 3], life: [2, 3.5], size: 0.018 },
        });
        jet({
          ...{ at: spot, way: to, from: from + after + 0.25, life: rng.range(1.2, 2.6), hot: 0 },
          ...{ long: rng.range(2, 4.5), mouth: 0.12, spread: rng.range(0.16, 0.34), dense: 0.9 },
        });
      }
    }

  // The fire runs back through the wound: one room after another goes, each a little harder than the last.
  const [run, steps] = [WHEN.spreadEnd - WHEN.spread, 17];
  for (let i = 0; i < steps; i++) {
    const k = i / (steps - 1);
    const from = WHEN.spread + k * run;
    const z = fireAt(from);
    const u = Math.min(1, Math.max(0, (CUT.from.z - z) / (CUT.from.z - CUT.to.z)));
    const at = cutPoint(u);
    // Beyond the end of the wound it breaks out between the plates.
    if (z > CUT.from.z) at.set(rng.range(-0.9, 0.9), 1.45, z);
    const way = v(rng.normal() * 0.2, 1, 0.35 + rng.normal() * 0.15);
    jet({
      ...{ at, way, from, life: rng.range(1.4, 2.4), long: 3 + 4.5 * k + rng.float(), mouth: 0.3 },
      ...{ spread: 0.24, hot: 1, dense: 1.8 },
    });
    // What comes out into the open shoots away as straight sheets, in pushes that grow weaker.
    for (const [after, share] of SHEETS)
      jet({
        ...{ at, way: v(way.x + rng.normal() * 0.2, 1, way.z), from: from + after },
        ...{ life: 0.55, long: (8 + 7 * k) * share, mouth: 0.42, spread: 0.55, hot: 1 },
        dense: 2.6 * share,
      });
    spray({
      ...{ at, way, from, during: 0.2, many: 420, wide: 0.7, speed: [1.5, 9], life: [0.5, 2.2] },
      ...{ size: 0.005, hot: 1 },
    });
    ball({
      ...{ at: at.clone().add(v(0, -0.75, 0)), go: v(0, 0, 0.5), from },
      ...{ size: 1.7 + 0.7 * k, life: rng.range(1.2, 1.9), style: 'real' },
    });
  }

  // The large one, deep inside: it blows out through the cut on both sides.
  for (const [at, way] of [
    [cutPoint(0.3), v(0.15, 1, 0.2)],
    [exitPoint(0.36), v(-0.1, -1, 0.15)],
  ] as const) {
    const from = WHEN.inner;
    jet({
      ...{ at, way, from, life: 2.6, long: 17, mouth: 0.6, spread: 0.34, hot: 1, dense: 1.9 },
    });
    jet({
      ...{ at, way, from: from + 0.5, life: 3, long: 14, mouth: 0.5, spread: 0.24, hot: 0 },
      dense: 1,
    });
    spray({
      ...{ at, way, from, during: 0.25, many: 3200, wide: 0.7, speed: [3, 26], life: [0.6, 3] },
      ...{ size: 0.008, hot: 1 },
    });
    ball({
      ...{ at: at.clone().addScaledVector(way, 1), go: way.clone().multiplyScalar(1.6), from },
      ...{ size: 13, life: 2.6, bright: 1.2, style: 'film' },
    });
  }

  // Both ends of each break flare up and vent.
  for (const [z, t] of [
    [7.4, WHEN.breakAft],
    [-5.6, WHEN.breakFore],
  ] as const) {
    for (let i = 0; i < 7; i++) {
      const s = i % 2 ? 1 : -1;
      const at = v(rng.range(-1.3, 1.3), rng.range(-0.8, 0.9), z + s * 0.9);
      const way = v(rng.normal() * 0.8, rng.normal() * 0.8, -s * 1.1);
      const hot = i % 3 === 0 ? 0 : 1;
      jet({
        at,
        way,
        from: t + rng.range(0, 1.6),
        life: rng.range(1.8, 4.2),
        long: hot ? rng.range(2, 4) : 7,
        mouth: 0.25,
        spread: 0.24,
        hot,
        dense: 1.2,
      });
    }
    spray({
      at: v(0, 0.2, z),
      way: v(-0.6, 0.6, 0),
      from: t,
      during: 2.4,
      many: 620,
      wide: 1.4,
      speed: [1.5, 13],
      life: [0.5, 2.4],
      size: 0.02,
      hot: 1,
    });
    ball({ at: v(0, 0, z + 0.3), from: t + 0.1, size: 3.4, life: 3, style: 'real' });
    ball({
      at: v(-0.8, 1, z),
      go: v(-0.7, 0.8, 0),
      from: t + 0.1,
      size: 13,
      life: 2.8,
      style: 'film',
    });
  }

  // The air of the rooms freezes as it comes out. It hangs over the wound in slow clouds that glitter in the sun.
  for (let i = 0; i < FROST.along; i++) {
    const u = (i + 0.5) / FROST.along;
    for (const [at, way] of [
      [cutPoint(u), v(-0.15, 1, 0)],
      [exitPoint(u), v(-0.1, -1, 0)],
    ] as const)
      spray({
        ...{ at, way, from: cutTime(u) + 0.3, during: FROST.during, many: FROST.each, wide: 1.1 },
        ...{ speed: FROST.speed, life: FROST.life, size: FROST.size, hot: 0 },
      });
  }
  // After the blast the same, and scrap no larger than a hand that still glows as it drifts off.
  for (const [hot, { many, speed, life, size }] of [
    [0, WRECK.ice],
    [1, WRECK.scrap],
  ] as const)
    spray({
      ...{ at: TANK.clone(), way: v(0, 1, 0), from: WHEN.blast + 0.1, during: 0.5, many, wide: 2 },
      ...{ speed, life, size, hot, rays: RAYS },
    });

  // One blast lights the next, all the way through the right side.
  for (const { at, from, size } of CHAIN_BLASTS) {
    for (let i = 0; i < LINK.balls; i++) {
      const way = v(0.7 + rng.normal() * 0.5, 0.5 + rng.normal() * 0.7, rng.normal() * 0.5);
      ball({
        ...{ at: at.clone().addScaledVector(way, 0.8), go: way.clone().multiplyScalar(4) },
        ...{ from: from + i * 0.05, size: LINK.size * size * rng.range(0.7, 1.15) },
        ...{ life: rng.range(...LINK.life), bright: LINK.bright, piece: -1 },
      });
    }
    for (const way of [v(0.5, 1, 0.1), v(0.6, -0.9, 0)])
      jet({
        ...{ at, way, from, life: 1.6, long: 12 * size, mouth: 0.6, spread: 0.32, hot: 1 },
        dense: 1.7,
      });
    spray({
      ...{ at, way: v(0.5, 0.6, 0), from, during: 0.06, many: LINK.sparks, wide: 1.3 },
      ...{ speed: [6, 46], life: [0.5, 2.2], size: 0.03, hot: 1 },
    });
  }
  spray({
    ...{ at: TANK, way: v(0, 1, 0), from: WHEN.blast, during: 0.03, many: SHELL.many, wide: 2 },
    ...{ rays: RAYS, speed: SHELL.speed, life: SHELL.life, size: SHELL.size, hot: 1 },
  });

  // The tank splits: a great white plume. Then its fuel and oxygen meet.
  jet({
    at: v(-0.4, 0.9, 9.6),
    way: v(-0.62, 0.8, -0.2),
    from: WHEN.plume,
    life: 1.9,
    long: 30,
    mouth: 0.7,
    spread: 0.42,
    hot: 0,
    dense: 0.6,
  });
  jet({
    at: v(0.8, 0.6, 10.6),
    way: v(0.8, 0.5, 0.35),
    from: WHEN.plume + 0.2,
    life: 1.6,
    long: 22,
    mouth: 0.5,
    spread: 0.4,
    hot: 0,
    dense: 0.55,
  });
  spray({
    at: v(-0.4, 0.9, 9.6),
    way: v(-0.62, 0.8, -0.2),
    from: WHEN.plume,
    during: 1.4,
    many: 1100,
    wide: 0.5,
    speed: [8, 24],
    life: [1.5, 4],
    size: 0.022,
    hot: 0,
  });
  spray({
    at: TANK,
    way: v(0, 1, 0),
    from: WHEN.blast,
    during: 0.08,
    many: 3600,
    wide: 2,
    speed: [6, 75],
    rays: RAYS,
    life: [1, 6.5],
    size: 0.045,
    hot: 1,
  });
  spray({
    at: TANK,
    way: v(-0.6, 0.2, -0.8),
    from: WHEN.blast,
    during: 0.08,
    many: 900,
    wide: 0.9,
    speed: [16, 60],
    life: [1.5, 6],
    size: 0.06,
    hot: 1,
  });
  spray({
    at: TANK,
    way: v(0, 1, 0),
    from: WHEN.blast + 0.2,
    during: 0.8,
    many: 1600,
    wide: 2,
    speed: [5, 18],
    life: [3, 8],
    size: 0.02,
    rays: RAYS,
    hot: 0,
  });
  for (let i = 0; i < FIREBALL.many; i++) {
    // A third of it goes up at once, at the tank.
    const run = Math.max(0, (1.5 * i) / (FIREBALL.many - 1) - 0.5);
    const way = some(1).normalize();
    ball({
      ...{
        at: TANK.clone()
          .lerp(BOW, run)
          .add(v(0, 0, run > 0 ? 0 : rng.normal() * FIREBALL.along))
          .addScaledVector(way, 2.5),
        go: way.clone().multiplyScalar(rng.range(...FIREBALL.speed) * (run > 0 ? 1 : 1.7)),
      },
      ...{
        from: WHEN.blast + FIREBALL.takes * run + rng.float() * 0.2,
        size: rng.range(...FIREBALL.size) * (run > 0 ? 1 : rng.range(0.4, 1.05)),
        life: rng.range(...FIREBALL.life) + FIREBALL.longer * (1 - run),
      },
      ...{ bright: FIREBALL.bright, style: 'film', piece: -1 },
    });
  }
  for (let i = 0; i < SECOND.many; i++) {
    const way = some(1).normalize();
    ball({
      ...{ at: v(rng.range(-1, 4), rng.range(0, 2), rng.range(-1, 9)), piece: -1, style: 'film' },
      ...{ go: way.multiplyScalar(rng.range(...SECOND.speed)), bright: SECOND.bright },
      ...{ from: WHEN.second + rng.float() * 0.08, size: rng.range(...SECOND.size) },
      life: rng.range(...SECOND.life),
    });
  }
  for (let i = 0; i < SMOKE.many; i++) {
    // Nothing holds it back: it flies straight away from the ship and thins out as it goes.
    const at = v(rng.range(-1, 2.8), rng.range(-0.8, 1.4), -12 + (i / (SMOKE.many - 1)) * 22);
    const go = some(1)
      .normalize()
      .multiplyScalar(rng.range(...SMOKE.speed));
    go.z += at.z * SMOKE.apart;
    ball({
      ...{ at, go, from: WHEN.blast + 0.5 + rng.float() * 0.7, size: rng.range(...SMOKE.size) },
      ...{ life: rng.range(...SMOKE.life), bright: SMOKE.bright, style: 'film', piece: -1 },
    });
  }
  for (const reach of [0.5, 1.1])
    spray({
      ...{ at: v(1.5, 1, 4), way: v(0, 1, 0), from: WHEN.second, during: 0.06, many: 900, wide: 2 },
      ...{ speed: [10 * reach, 80 * reach], life: [0.8, 3.5], size: 0.05, hot: 1, rays: RAYS },
    });
  for (let i = 0; i < TORCH.many; i++) {
    const from = WHEN.blast + rng.range(...TORCH.starts);
    jets.push({
      ...{ at: v(0, 0, 0), way: some(1).normalize(), piece: -1, ride: i, seed: rng.float() * 50 },
      ...{ from, life: rng.range(...TORCH.life), long: rng.range(...TORCH.long), hot: 1 },
      ...{ mouth: rng.range(...TORCH.mouth), spread: rng.range(...TORCH.spread) },
      dense: rng.range(...TORCH.dense),
    });
  }
  // Three of the great pieces burn at their torn ends, and the fire turns with them.
  for (const f of GREAT) {
    const { at, way, after, long, piece: on } = f;
    jets.push({
      ...{ at: v(...at), way: v(...way).normalize(), piece: on, seed: rng.float() * 50 },
      ...{ from: WHEN.blast + after, life: 4.4, long, mouth: 0.7, spread: 0.42, hot: 1, dense: 4 },
    });
  }
  // He lives: his small thrusters stop the turn.
  for (const [i, { at }] of HIS_PUFFS.entries())
    for (const s of [1, -1])
      jets.push({
        ...{ at: v(0, 0, 0.35 * s), way: v(0.2, i % 2 ? -s : s, 0.1 * s), piece: -1, ride: 'his' },
        ...{ seed: 3 + i * 7 + s, from: at, life: 0.4, long: 1.5, mouth: 0.05, spread: 0.3 },
        ...{ hot: 0, dense: 5 },
      });
  for (const { at: place, after, size } of LATER) {
    const [at, from] = [new Vector3(...place), WHEN.blast + after];
    for (let i = 0; i < 4; i++)
      ball({
        ...{
          at: at.clone().add(some(0.12 * size * (i / 4))),
          go: some(0.8),
          from: from + i * 0.07,
        },
        ...{ size: size * rng.range(0.6, 1.1), life: rng.range(1, 1.7), bright: LINK.bright },
        skip: LINK.skip,
      });
    spray({
      ...{ at, way: some(1), from, during: 0.3, many: LINK.sparks / 2, wide: 0.75 },
      ...{ speed: [4, 27], life: [0.3, 1.5], size: 0.014, hot: 1, piece: piece(at) },
    });
  }
  // What is trapped in the wreck still burns, and goes out piece by piece.
  for (let i = 0; i < 14; i++) {
    const at = v(rng.range(-1.2, 1.2), rng.range(-0.6, 0.9), -5.4 - rng.float() * 1.6);
    if (i % 3 === 1) at.set(rng.range(-5.6, -3.4), rng.range(-1, 0.2), rng.range(3, 7));
    if (i % 3 === 2) at.set(rng.range(3.4, 4.4), rng.range(-0.5, 0.3), rng.range(2, 7));
    const from = WHEN.blast + 1 + rng.float() * 11;
    const way = v(rng.normal(), rng.normal() + 0.4, i % 3 ? rng.normal() : 1.4);
    jet({
      at,
      way,
      from,
      life: rng.range(1.2, 3),
      long: rng.range(1.6, 3.6),
      mouth: 0.18,
      spread: 0.2,
      hot: i % 4 ? 1 : 0,
      dense: 1.3,
    });
    spray({
      at,
      way,
      from,
      during: 0.4,
      many: 70,
      wide: 0.8,
      speed: [1.5, 9],
      life: [0.5, 2],
      size: 0.016,
      hot: 1,
      piece: piece(at),
    });
  }
  return { jets, balls, sprays };
}

/** Where a spray leaves from, which way, and how fast its part flies just then: once the ship is apart, its parts are far. */
export function leaves(s: Spray): { at: Vector3; way: Vector3; go: Vector3 } {
  const [at, way, go] = [s.at.clone(), s.way.clone(), v(0, 0, 0)];
  if (s.piece < 0 || s.from < WHEN.blast) return { at, way, go };
  const [now, soon, step] = [new Matrix4(), new Matrix4(), 0.05];
  piecePose(s.piece, s.from, now);
  piecePose(s.piece, s.from + step, soon);
  go.copy(s.at).applyMatrix4(soon);
  at.applyMatrix4(now);
  go.sub(at).divideScalar(step);
  return { at, way: way.transformDirection(now), go };
}

/** Moves a place on the ship along with its part. */
export const carried = (at: Vector3, piece: number, poses: readonly Matrix4[], out: Vector3) =>
  piece < 0 ? out.copy(at) : out.copy(at).applyMatrix4(poses[piece]!);
