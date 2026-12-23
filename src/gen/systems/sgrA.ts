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
import type { EntryLane, OrbitSpec, SystemSpec } from '@/contracts/system';
import type { BodyState } from '@/contracts/transit';
import { C_SU, SHIP_RADIUS_SU } from '@/contracts/units';
import { hypot, makeRng, PI, sinh, TAU } from '@/core';
import { transitSim } from '@/sim/transit';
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
import { DINER, HOLE, referenceTracks, type Track } from './sgrA-brake';
import { type Range, TABLES } from './tables';
import type { ArchetypeDef, GenParams } from './types';

const TUNING = {
  stageRadius: 700,
  /**
   * None points at the hole. Centre meets the braking circle without any steering, port stays clear of
   * the gas and needs a nudge inward, starboard starts on the wrong side and needs a turn.
   */
  lanes: { port: -290, centre: -165, starboard: 175 },

  hole: {
    horizon: 60,
    /** 4.3 million Suns. */
    mass: 4.3e6,
    spinLook: 0.9,
    anchor: { ringRadius: 300, minRadius: 96 },
    /**
     * What the hold is about: a hands-off line settles at 168 su, just outside the burning gas, and sheds
     * 0.18 of rapidity per second there. Reeled in to 130 su it sheds 0.28 and the ship heats up. A stop
     * from the speed limit takes 8 to 12 seconds on the player's clock.
     */
    spin: { zoneRadius: 230, rate: 0.38, sense: 1 as const },
    decay: { iscoRadius: 180, rate: 3 },
    /** Only the inner flow burns, so that the braking circle just outside it can be held for a long time. */
    heat: { radius: 160, rate: 0.35 },
    /** Ships slower than about a third of light speed fall back instead of leaving. */
    gravity: { mu: 700, soft: 20 },
    /** The longest pass that stays outside the anchor minimum sheds 0.5 of rapidity. */
    flow: { inner: 100, outer: 260, k: 0.0625 },
    disk: { inner: 90, outer: 260 },
  },

  diner: { a: 420, beta: 0.12, angle: 2.6, ring: 30, minRadius: 5 },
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
    triesPerStar: 400,
    /** Start over when the first stars leave no room for the rest. */
    setTries: 8,
    /** Clear space, su. */
    gap: { star: 6, dinerRing: 6, ship: 1 },
    names: ['S2', 'S14', 'S29', 'S38', 'S55', 'S62', 'S4711', 'S4714'],
  },
  /** Ships drifting in at these rapidities without touching a button never meet a star. */
  drifters: [1, 1.2, 1.6, 2, 2.6, 3, 3.3],
  /** Port is the gentle lane: it is safe even for a very slow ship. */
  portDrifters: [0.6, 0.8],
  drift: { step: 1 / 30, strideTicks: 4, coarse: 8, maxSeconds: 60 },

  pickups: {
    /**
     * A ship that arrives with an empty tank must still be able to win from any lane. So each lane opens
     * with enough fuel for the thirstiest flight, which steers for 3.8 s in all: starboard at 1.7. It lies right
     * at the rim, where a ship has it before it needs it, and beyond the reach of any star.
     */
    laneFuel: { steerSeconds: 4.2, fromRim: 2 },
    /** The usual fuel income of a stage waits on the braking circle. */
    circleFuel: { from: 0.7, span: -0.9, count: 3 },
    circleRadius: 168,
    /** Snack pods on the braking circle, in the order a braking ship meets them. */
    snacks: { from: [2.6, 3.2] as Range, step: -0.8 },
    /** Scrap in the inner flow, for the greedy. */
    scrap: { r: 128, from: [-0.6, 0.6] as Range, span: -2, count: 5 },
    boost: { r: 150, from: [0.2, 1] as Range },
  },
};

/** Fixed random stream behind the fallback layout. */
const FALLBACK_SEED = 79;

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

const pa: BodyState = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };
const pb: BodyState = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };

/** Faster than any S-star or the diner ever moves, su per second. */
const TOP_BODY_SPEED = 0.45 * C_SU;

/** True when two bodies stay at least `need` apart for `seconds`. */
function staysApart(
  spec: SystemSpec,
  a: number,
  b: number,
  need: number,
  seconds: number,
): boolean {
  for (let t = 0; t < seconds; ) {
    transitSim.bodyState(spec, a, t, pa);
    transitSim.bodyState(spec, b, t, pb);
    const spare = hypot(pa.x - pb.x, pa.y - pb.y) - need;
    if (spare < 0) return false;
    // Nothing can happen before the gap has had time to close.
    t += Math.max(spare / (2 * TOP_BODY_SPEED), TUNING.drift.step);
  }
  return true;
}

/**
 * True when every line stays outside everything the star does: its surface, its heat and its anchor
 * ring. A ship on such a line flies exactly as if the star were not there.
 */
function missesShips(spec: SystemSpec, star: number, tracks: Track[]): boolean {
  const { radius, heat, anchor } = spec.bodies[star]!;
  const reach = Math.max(radius + SHIP_RADIUS_SU, heat!.radius, anchor!.ringRadius);
  const need = reach + TUNING.stars.gap.ship;
  const { step, coarse } = TUNING.drift;
  const perStep = (C_SU + TOP_BODY_SPEED) * step;
  // Star positions by step, worked out when first needed: all lines share the same clock.
  const seen: Array<{ x: number; y: number } | undefined> = [];
  for (const [n, track] of tracks.entries()) {
    for (let i = 0; i < track.length; ) {
      const ship = track[i]!;
      let at = seen[i];
      if (!at) {
        transitSim.bodyState(spec, star, ship.t, pa);
        at = { x: pa.x, y: pa.y };
        seen[i] = at;
      }
      const spare = hypot(at.x - ship.x, at.y - ship.y) - need;
      if (spare < 0) {
        // The line that is hardest to miss goes first next time. The order does not change the answer.
        tracks.splice(n, 1);
        tracks.unshift(track);
        return false;
      }
      // Nothing can happen before the gap has had time to close. Landing on round steps saves work.
      const next = i + Math.max(1, Math.floor(spare / perStep));
      i = next - i > coarse ? next - (next % coarse) : next;
    }
  }
  return true;
}

function addStars(d: Draft, rng: Rng): void {
  const s = TUNING.stars;
  const tracks = clearTracks(d);
  const names = rng.shuffle([...s.names]);
  const count = rng.int(...s.count);
  const dinerPeriod = d.bodies[DINER]!.orbit!.period;
  const period = dinerPeriod / s.orbitsPerDinerOrbit;
  const firstDir = rng.chance(0.5) ? 1 : -1;
  // Shares its list of bodies with the draft, so it always shows the stars placed so far.
  const stage = toSpec(d);

  const isClear = (id: number): boolean => {
    const { radius } = d.bodies[id]!;
    if (!missesShips(stage, id, tracks)) return false;
    if (!staysApart(stage, id, DINER, radius + TUNING.diner.ring + s.gap.dinerRing, dinerPeriod)) {
      return false;
    }
    for (let other = DINER + 1; other < id; other++) {
      const need = radius + d.bodies[other]!.radius + s.gap.star;
      if (!staysApart(stage, id, other, need, period)) return false;
    }
    return true;
  };

  const place = (i: number): boolean => {
    const star = makeStar(rng, {
      name: names[i]!,
      radius: rng.range(...s.radius),
      tempK: rng.range(...s.tempK),
      mass: s.mass,
    });
    for (let tries = 0; tries < s.triesPerStar; tries++) {
      const { id } = addBody(d, star, -1, {
        a: s.a,
        e: rng.range(...s.e),
        argPeri: rng.range(-PI, PI),
        meanAnomaly0: (-TAU * rng.range(...s.periapsisAt)) / period,
        period,
        // Alternating, so that there is always one to brake against and one to correct with.
        dir: i % 2 === 0 ? firstDir : firstDir === 1 ? -1 : 1,
      });
      if (isClear(id)) return true;
      d.bodies.pop();
    }
    return false;
  };

  for (let set = 0; set < s.setTries; set++) {
    let placed = 0;
    while (placed < count && place(placed)) placed++;
    if (placed === count) return;
    d.bodies.length = DINER + 1;
  }
}

/* ---------- pickups ---------- */

function addPickups(d: Draft, rng: Rng, budget: Loot): void {
  const t = TUNING.pickups;
  const { jitter } = TABLES.loot;
  const share = (total: number | undefined, count: number) =>
    ((total ?? 0) * (1 + rng.range(-jitter, jitter))) / count;

  const { steerSeconds, fromRim } = t.laneFuel;
  const laneFuel = steerSeconds * d.p.balance.transit.steerFuelPerSecond;
  for (const x of Object.values(TUNING.lanes)) {
    const rimY = -Math.sqrt(TUNING.stageRadius * TUNING.stageRadius - x * x);
    for (const spot of trailSpots(x, rimY + fromRim, 0, 1)) addPickup(d, 'fuel', laneFuel, spot);
  }
  const { from, span, count } = t.circleFuel;
  for (const spot of pickupArc(HOLE, t.circleRadius, from, span, count)) {
    addPickup(d, 'fuel', (budget.fuel ?? 0) / count, spot);
  }
  const arcs = [['scrap', t.scrap.r, t.scrap]] as const;
  // Snack pods come whole.
  const pods = Math.round(budget.snacks ?? 0);
  const row = t.snacks.step * (pods - 1);
  for (const spot of pickupArc(HOLE, t.circleRadius, rng.range(...t.snacks.from), row, pods)) {
    addPickup(d, 'snacks', TABLES.loot.piece.snacks, spot);
  }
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
  checks: { allowRings: STAR_PAIRS, noPassThrough: true, extraFuel: true },
  generate: build,
  fallback: (p) => build(makeRng(FALLBACK_SEED), p),
};
