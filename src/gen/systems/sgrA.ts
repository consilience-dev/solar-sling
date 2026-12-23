/**
 * The finale: Sagittarius A* and the A★ Diner. Everything learned on the way in is used backwards.
 *
 * The hole turns counter-clockwise. A ship that passes it on the west side swings clockwise, against
 * the spin, and sheds speed for as long as it holds on. The hole, the hot flow, the diner and the
 * lanes are the same in every run, so what a player learns on one try still holds on the next. Only
 * the S-stars, the snack pods and the colours change.
 */
import type { BalanceConfig } from '@/contracts/balance';
import type { Rng } from '@/contracts/core-api';
import type { Vec2 } from '@/contracts/math';
import type { EntryLane, OrbitSpec, SystemSpec } from '@/contracts/system';
import { C_SU, SHIP_RADIUS_SU } from '@/contracts/units';
import { hypot, makeRng, PI, sinh, TAU } from '@/core';
import {
  addBody,
  circular,
  createDraft,
  type Draft,
  finish,
  makeCompact,
  makeStar,
  makeStation,
} from './kit';
import { addPickup, type Loot, lootBudget, pickupArc, trailSpots } from './pickups';
import { orbitPos } from './rails';
import { DINER, HOLE, referenceTracks, type Track } from './sgrA-brake';
import { type Range, TABLES } from './tables';
import type { ArchetypeDef, GenParams } from './types';

const TUNING = {
  stageRadius: 700,
  /**
   * None points at the hole. Centre meets the braking circle without any steering, port stays clear of
   * the gas and needs a nudge inward, starboard starts on the wrong side but has fuel for the turn.
   */
  lanes: { port: -290, centre: -165, starboard: 175 },

  hole: {
    horizon: 60,
    /** 4.3 million Suns. */
    mass: 4.3e6,
    spinLook: 0.9,
    anchor: { ringRadius: 300, minRadius: 96 },
    /** Half a turn at 150 su against the spin sheds about 0.8 of rapidity. */
    spin: { zoneRadius: 270, rate: 0.15, sense: 1 as const },
    decay: { iscoRadius: 180, rate: 3 },
    /** Only the inner flow burns, so that the braking circle just outside it can be held for a long time. */
    heat: { radius: 160, rate: 0.35 },
    /** Ships slower than about a third of light speed fall back instead of leaving. */
    gravity: { mu: 700, soft: 20 },
    /** The longest pass that stays outside the anchor minimum sheds 0.5 of rapidity. */
    flow: { inner: 100, outer: 260, k: 0.0625 },
    disk: { inner: 90, outer: 260 },
  },

  diner: { a: 420, beta: 0.12, angle: 3.4, ring: 30, minRadius: 5 },
  dock: { maxRelBeta: 0.25, holdSeconds: 1.5 },

  stars: {
    count: [4, 6] as Range,
    /**
     * All S-stars share this semi-major axis and go round exactly twice per diner orbit, so the whole
     * stage repeats and one diner orbit of checking holds for ever.
     */
    a: 420,
    orbitsPerDinerOrbit: 2,
    /** The stage rim limits how stretched the orbits can be: periapsis 202 to 220, apoapsis up to 638. */
    e: [0.476, 0.52] as Range,
    radius: [8, 12] as Range,
    tempK: [12000, 30000] as Range,
    mass: 12,
    /** Each star dives past the hole within this many seconds, while the player is there to use it. */
    periapsisAt: [8, 55] as Range,
    triesPerStar: 1000,
    /** Clear space, su. */
    gap: { star: 6, dinerRing: 6, ship: 6 },
    names: ['S2', 'S14', 'S29', 'S38', 'S55', 'S62', 'S4711', 'S4714'],
  },
  /** Ships drifting in at these rapidities without touching a button never meet a star. */
  drifters: [1, 1.2, 1.6, 2, 2.6, 3, 3.3],
  /** Port is the gentle lane: it is safe even for a very slow ship. */
  portDrifters: [0.6, 0.8],
  drift: { step: 1 / 30, strideTicks: 4, maxSeconds: 60 },

  pickups: {
    /**
     * Shares of the fuel budget. A ship that arrives with an empty tank must still be able to win from
     * any lane: port and starboard start with what the turn costs, and the braking circle holds enough
     * to steer to the diner. The lane pods sit beyond the reach of any star.
     */
    fuel: {
      port: { fromY: -622, step: 11, count: 1, share: 0.24 },
      starboard: { fromY: -670, step: 11, count: 2, share: 0.48 },
      circle: { from: 0.7, span: -0.9, count: 2, share: 0.48 },
    },
    circleRadius: 168,
    /** Snack pods on the braking circle, in the order a braking ship meets them. */
    snacks: { from: [2.6, 3.2] as Range, span: -1.6, count: 3 },
    /** Scrap in the inner flow, for the greedy. */
    scrap: { r: 128, from: [-0.6, 0.6] as Range, span: -2, count: 5 },
    boost: { r: 150, from: [0.2, 1] as Range },
  },
};

/** Fixed random stream behind the fallback layout. */
const FALLBACK_SEED = 4154;

const LANES: EntryLane[] = [
  { offset: TUNING.lanes.port, label: 'port' },
  { offset: TUNING.lanes.centre, label: 'centre' },
  { offset: TUNING.lanes.starboard, label: 'starboard' },
];

const dinerOrbit = (): OrbitSpec => {
  const { a, beta, angle } = TUNING.diner;
  return circular(a, beta, angle, TUNING.hole.spin.sense);
};

const toSpec = (d: Draft): SystemSpec => ({
  ...finish(d),
  entryLanes: LANES.map((lane) => ({ ...lane })),
  exitBearings: [],
});

/* ---------- S-stars ---------- */

/** Where a ship goes that enters on a lane and never touches the controls. No star is involved. */
function driftTrack(offset: number, w: number): Track {
  const { gravity, flow } = TUNING.hole;
  const { step, maxSeconds } = TUNING.drift;
  const R = TUNING.stageRadius;
  let x = offset;
  let y = TABLES.stage.entryInset - Math.sqrt(R * R - x * x);
  let px = 0;
  let py = sinh(w);
  const track: Track = [];
  for (let t = 0; t < maxSeconds && hypot(x, y) < R; t += step) {
    track.push({ t, x, y });
    const d = hypot(x, y);
    const pull = (-gravity.mu * step) / (d * d + gravity.soft * gravity.soft) / d;
    const keep = d >= flow.inner && d <= flow.outer ? 1 - flow.k * step : 1;
    px = (px + pull * x) * keep;
    py = (py + pull * y) * keep;
    const move = (C_SU * step) / Math.sqrt(1 + px * px + py * py);
    x += px * move;
    y += py * move;
  }
  return track;
}

/** Per balance, because it holds the ship and the steering. */
const tracksFor = new WeakMap<BalanceConfig, Track[]>();
/**
 * Lines that no S-star may cross: ships that drift in without input, and the braking lines that prove
 * the finale can be won. They are the same for every seed, so they are worked out once.
 */
function clearTracks(d: Draft): Track[] {
  const { balance } = d.p;
  let tracks = tracksFor.get(balance);
  if (!tracks) {
    tracks = [
      ...LANES.flatMap((lane) => TUNING.drifters.map((w) => driftTrack(lane.offset, w))),
      ...TUNING.portDrifters.map((w) => driftTrack(TUNING.lanes.port, w)),
      ...referenceTracks(toSpec(d), balance, TUNING.drift.strideTicks),
    ];
    tracksFor.set(balance, tracks);
  }
  return tracks;
}

const pa: Vec2 = { x: 0, y: 0 };
const pb: Vec2 = { x: 0, y: 0 };

/** Fastest the stars and the diner can close in on each other, su per second. */
const TOP_CLOSING_SPEED = 0.95 * C_SU;

/** True when two orbits around the hole stay at least `need` apart for `seconds`. */
function staysApart(a: OrbitSpec, b: OrbitSpec, need: number, seconds: number): boolean {
  for (let t = 0; t < seconds; ) {
    orbitPos(a, t, pa);
    orbitPos(b, t, pb);
    const spare = hypot(pa.x - pb.x, pa.y - pb.y) - need;
    if (spare < 0) return false;
    // Nothing can happen before the gap has had time to close.
    t += Math.max(spare / TOP_CLOSING_SPEED, TUNING.drift.step);
  }
  return true;
}

function missesShips(tracks: Track[], orbit: OrbitSpec, radius: number): boolean {
  const need = radius + SHIP_RADIUS_SU + TUNING.stars.gap.ship;
  const closing = C_SU + TOP_CLOSING_SPEED;
  for (const track of tracks) {
    for (let i = 0; i < track.length; ) {
      const at = track[i]!;
      orbitPos(orbit, at.t, pa);
      const spare = hypot(pa.x - at.x, pa.y - at.y) - need;
      if (spare < 0) return false;
      i += Math.max(1, Math.floor(spare / closing / TUNING.drift.step));
    }
  }
  return true;
}

function addStars(d: Draft, rng: Rng): void {
  const s = TUNING.stars;
  const diner = d.bodies[DINER]!;
  const tracks = clearTracks(d);
  const names = rng.shuffle([...s.names]);
  const count = rng.int(...s.count);
  const dinerPeriod = diner.orbit!.period;
  const period = dinerPeriod / s.orbitsPerDinerOrbit;
  const firstDir = rng.chance(0.5) ? 1 : -1;
  for (let i = 0; i < count; i++) {
    const radius = rng.range(...s.radius);
    for (let tries = 0; tries < s.triesPerStar; tries++) {
      const orbit: OrbitSpec = {
        a: s.a,
        e: rng.range(...s.e),
        argPeri: rng.range(-PI, PI),
        meanAnomaly0: (-TAU * rng.range(...s.periapsisAt)) / period,
        period,
        // Alternating, so that there is always one to brake against and one to correct with.
        dir: i % 2 === 0 ? firstDir : firstDir === 1 ? -1 : 1,
      };
      const clear =
        staysApart(
          orbit,
          diner.orbit!,
          radius + TUNING.diner.ring + s.gap.dinerRing,
          dinerPeriod,
        ) &&
        d.bodies
          .slice(DINER + 1)
          .every((b) => staysApart(orbit, b.orbit!, radius + b.radius + s.gap.star, period)) &&
        missesShips(tracks, orbit, radius);
      if (!clear) continue;
      const tempK = rng.range(...s.tempK);
      const star = makeStar(rng, { name: names[i]!, radius, tempK, mass: s.mass });
      addBody(d, star, -1, orbit);
      break;
    }
  }
}

/* ---------- pickups ---------- */

function addPickups(d: Draft, rng: Rng, budget: Loot): void {
  const t = TUNING.pickups;
  const { jitter } = TABLES.loot;
  const share = (total: number | undefined, count: number) =>
    ((total ?? 0) * (1 + rng.range(-jitter, jitter))) / count;

  const fuel = budget.fuel ?? 0;
  for (const side of ['port', 'starboard'] as const) {
    const { fromY, step, count, share: part } = t.fuel[side];
    for (const spot of trailSpots(TUNING.lanes[side], fromY, step, count)) {
      addPickup(d, 'fuel', (part * fuel) / count, spot);
    }
  }
  const { circle } = t.fuel;
  for (const spot of pickupArc(HOLE, t.circleRadius, circle.from, circle.span, circle.count)) {
    addPickup(d, 'fuel', (circle.share * fuel) / circle.count, spot);
  }
  const arcs = [
    ['snacks', t.circleRadius, t.snacks],
    ['scrap', t.scrap.r, t.scrap],
  ] as const;
  for (const [kind, r, arc] of arcs) {
    const amount = share(budget[kind], arc.count);
    for (const spot of pickupArc(HOLE, r, rng.range(...arc.from), arc.span, arc.count)) {
      addPickup(d, kind, amount, spot);
    }
  }
  // Only when the map advertises them.
  for (let i = 0; i < (budget.boost ?? 0); i++) {
    const [spot] = pickupArc(HOLE, t.boost.r, rng.range(...t.boost.from) + i, 0, 1);
    addPickup(d, 'boost', TABLES.loot.piece.boost, spot!);
  }
  for (let i = 0; i < (budget.exotic ?? 0); i++) {
    const [spot] = pickupArc(HOLE, t.scrap.r, PI + i, 0, 1);
    addPickup(d, 'exotic', TABLES.loot.piece.exotic, spot!);
  }
}

/* ---------- the stage ---------- */

function build(rng: Rng, p: GenParams): SystemSpec {
  const { hole, diner } = TUNING;
  const d = createDraft(rng, p, 'sgrA', {
    radius: TUNING.stageRadius,
    palette: 'abyss',
    dir: hole.spin.sense,
  });
  if (!d.backdrop.features.includes('coreGlow')) d.backdrop.features.push('coreGlow');

  const compact = makeCompact(rng, 'blackHole', {
    name: p.node.name,
    mass: hole.mass,
    horizon: hole.horizon,
    spin: hole.spinLook,
  });
  const { visual } = compact;
  if (visual.type === 'blackHole' && visual.disk) Object.assign(visual.disk, hole.disk);
  addBody(d, {
    ...compact,
    anchor: { ...hole.anchor },
    heat: { ...hole.heat },
    spin: { ...hole.spin },
    decay: { ...hole.decay },
  });
  d.fields.push(
    { kind: 'gravity', body: HOLE, ...hole.gravity, maxRadius: TUNING.stageRadius },
    { kind: 'drag', body: HOLE, ...hole.flow },
  );

  const station = makeStation(rng, 'A★ Diner', 'diner');
  const anchor = { ringRadius: diner.ring, minRadius: diner.minRadius };
  addBody(d, { ...station, anchor }, -1, dinerOrbit());
  d.dock = { body: DINER, radius: diner.ring, ...TUNING.dock };

  addPickups(d, rng.fork('pickups'), lootBudget(p));
  addStars(d, rng.fork('stars'));
  return toSpec(d);
}

const MAX_BODIES = DINER + 1 + TUNING.stars.count[1];

/** S-stars sweep through the rings of the hole, the diner's orbit and each other. They never touch. */
const STAR_PAIRS = Array.from({ length: MAX_BODIES }, (_, a) =>
  Array.from({ length: MAX_BODIES }, (_, b) => [a, b] as const),
)
  .flat()
  .filter(([a, b]) => a < b && b > DINER);

export const sgrA: ArchetypeDef = {
  id: 'sgrA',
  // Not every lane is safe for a ship that drifts in very slowly. sgrA.test.ts says which ones are.
  checks: { allowRings: STAR_PAIRS, noPassThrough: true },
  generate: build,
  fallback: (p) => build(makeRng(FALLBACK_SEED), p),
};
