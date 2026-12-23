/**
 * Two black holes whirling around each other, and chains of rocks and wrecks that lead to them.
 *
 * - The outer chain runs round the outside: slow, safe, small gains.
 * - The inner chain dives to the edge of the holes' rings. From there the expert line is a
 *   figure-eight, around one hole and then around the other the opposite way: the biggest swings of
 *   the system, taken in the hot discs.
 * - The centre lane passes between the holes for a ship at par that does nothing.
 */
import type { Rng } from '@/contracts/core-api';
import type { BodySpec, SystemSpec } from '@/contracts/system';
import { SHIP_RADIUS_SU } from '@/contracts/units';
import { clamp, lerp, makeRng, PI, TAU, tanh } from '@/core';
import { type Cast, castChains, chainPickups } from './cast';
import { laneIsClear } from './checks';
import {
  addBody,
  addPair,
  aimAtLane,
  aimBody,
  aimPair,
  anchorFor,
  circular,
  createDraft,
  type Draft,
  entryLanes,
  finish,
  gainUnit,
  type LooseBody,
  makeBarycentre,
  makeCompact,
  parEntryW,
  parTime,
  starName,
  TABLES,
} from './kit';
import { addPrizes, angularSpeed, portions, rippleDeflection } from './kit-g6';
import {
  addPickup,
  fillArcs,
  type HarvestArc,
  harvestArcs,
  lootBudget,
  sprinklePickups,
} from './pickups';
import type { ArchetypeDef, GenParams } from './types';

const TUNING = {
  /** Small, so that the inner chain ends within reach of the holes. At 550 su a steady pilot never got there. */
  stageRadius: [430, 480] as const,
  /**
   * The small bodies offer as much as those of any plain system: `chains` steps of par, whatever the map
   * promises here. The holes come on top, as the risky prize. The lighter one gives the biggest swing
   * the rules allow, in steps of par times the promised boost.
   */
  gain: { chains: 2, lighterHole: 0.7 },
  /** What survives this close to two black holes: rocks, wrecks and a few battered planets. */
  cast: { asteroid: 5, wreck: 2, comet: 2, planet: 2 } satisfies Cast,
  planets: ['lava', 'rocky', 'ice'] as const,
  /** Small bodies per chain besides the gates: with those and the two holes, 14 at most. */
  chains: { outer: [4, 4], inner: [3, 5] } as const,
  /** Clear space between the holes' rings, or the rubble, and the lowest chain body's ring. */
  chainGap: 6,
  /** Distance between the holes at tier 0 and tier 1, and its spread. */
  separation: [98, 66] as const,
  separationSpread: 4,
  /** Gap between the two anchor rings, as a share of the separation. */
  ringGap: [0, 0.06] as const,
  horizon: [5, 9] as const,
  leastRatio: 0.6,
  /** Anchor ring in horizon radii. A lone hole has 9; here each hole keeps its own half. */
  ring: 5,
  /** The hot disc and its heat end here, in horizon radii, well inside the ring. */
  disk: 3.2,
  massPerHorizon: 5,
  spin: [0.5, 0.9] as const,
  /** Top speed of the lighter hole at tier 0 and tier 1. */
  topBeta: [0.4, 0.45] as const,
  /** Where the coreward-running hole is when a par ship reaches the middle, rad past due east.
   *  An eighth of a turn early leaves the middle open and gives the largest gain that is still safe. */
  aim: {
    angle: -PI / 4,
    /** At the slowest entry speed the gap closes on the ship as it leaves, so the holes run further ahead. */
    lead: PI / 6,
    /** Tier from which on no lead is needed. */
    leadUntil: 0.12,
    jitter: 0.25,
    tries: 12,
  },
  ripples: { wavelength: [90, 140] as const, deflectionDeg: [2.3, 3.7] as const },
  rubble: {
    most: 2,
    /** Orbit: this far outside the holes' rings, between them and the chains. */
    fromRings: 20,
    /** Kepler would send rubble round at half the speed of light, too fast to dodge. This stretches its period. */
    slowdown: 2.2,
    rocks: [3, 5] as const,
    rockRadius: [1.4, 2.6] as const,
    /** Rocks sit this far inside or outside the pickup they guard. */
    offset: [8, 14] as const,
    /** How far a clump may stray from an even spread around the orbit, rad. */
    scatter: 0.5,
    /** Length of a clump along its orbit, su. */
    length: 34,
    tint: ['#8d7f96', '#a08672', '#74808f'] as const,
  },
  loot: {
    /** Closest arc to a hole, in horizon radii: inside the hot disc, where only the player's own reel goes. */
    innermost: 2.7,
    /** Share of the fuel and scrap on the arcs around the holes. The chains have the rest. */
    holeShare: 0.45,
    /** Share of the exotic matter where the rings meet, when there is rubble to hold the rest. */
    crossShare: 0.5,
    clearance: 1.5,
  },
  fallback: {
    radius: 570,
    separation: 82,
    ratio: 0.8,
    ringGap: 0.03,
    spin: 0.7,
    wavelength: 115,
    deflectionDeg: 3,
    /** Just inside the port lane, so its ring crosses the lane and the boulder never does. */
    boulder: { radius: 4, orbit: 0.97 },
  },
};

interface Shape {
  radius: number;
  separation: number;
  ratio: number;
  ringGap: number;
  spin: number;
  dir: 1 | -1;
  /** True when the heavier hole is the one that runs coreward as the ship arrives. */
  heavyFirst: boolean;
  aim: number;
  wavelength: number;
  deflectionDeg: number;
}

function hole(rng: Rng, name: string, horizon: number, spin: number, sense: 1 | -1): LooseBody {
  const body = makeCompact(rng, 'blackHole', {
    name,
    horizon,
    spin,
    spinSense: sense,
    mass: TUNING.massPerHorizon * horizon,
  });
  const edge = TUNING.disk * horizon;
  if (body.heat) body.heat.radius = edge;
  if (body.visual.type === 'blackHole' && body.visual.disk) body.visual.disk.outer = edge;
  body.anchor!.ringRadius = TUNING.ring * horizon;
  return body;
}

type Pair = readonly [BodySpec, BodySpec];

/**
 * The buoy at the barycentre, the two holes at their right speed and phase, and the ripples.
 * Returns the heavier hole first, and the holes in the order in which a ship swings around them.
 */
function addHoles(d: Draft, rng: Rng, s: Shape): { holes: Pair; order: Pair } {
  const { p } = d;
  const buoy = addBody(d, makeBarycentre(rng, `${d.name} buoy`));
  const horizons = (s.separation * (1 - s.ringGap)) / TUNING.ring;
  const heavy = horizons / (1 + s.ratio);
  const limit = tanh(TUNING.gain.lighterHole * gainUnit(p));
  const top = Math.min(limit, lerp(...TUNING.topBeta, d.tier));
  const holes = addPair(
    d,
    hole(rng, starName(d.name, 0), heavy, s.spin, d.dir),
    hole(rng, starName(d.name, 1), s.ratio * heavy, s.spin, d.dir),
    {
      separation: s.separation,
      massRatio: s.ratio,
      relBeta: top * (1 + s.ratio),
      angle: 0,
    },
  );
  // Written for a counter-clockwise pair. Mirrored otherwise, so that bodies run coreward in the west.
  const [first, second] = s.heavyFirst ? holes : [holes[1], holes[0]];
  aimBody(first, d.dir > 0 ? s.aim : PI - s.aim, parTime(p, d.radius));
  aimPair(first, second);

  // A pattern of two arms that turns with the pair. The sign of the wavelength makes it run outward
  // for either sense of rotation.
  const ripples = {
    kind: 'gwave' as const,
    body: buoy.id,
    amplitude: 1,
    wavelength: d.dir * s.wavelength,
    omega: angularSpeed(holes[0].orbit!),
    radius: d.radius,
  };
  const stage = { radius: d.radius, entryLanes: entryLanes(d.radius) };
  ripples.amplitude = (s.deflectionDeg * PI) / 180 / rippleDeflection(stage, ripples, p);
  d.fields.push(ripples);
  return { holes, order: [first, second] };
}

/** A few rocks travelling together, and the spot between them. */
interface Clump {
  a: number;
  angle: number;
  angVel: number;
}

function rock(d: Draft, rng: Rng, name: string, size: readonly [number, number]): LooseBody {
  return {
    kind: 'asteroid',
    name: `${d.name} ${name}`,
    radius: rng.range(...size),
    mass: 0,
    collide: 'bounce',
    damage: TABLES.damage.planet,
    anchor: null,
    heat: null,
    scoop: null,
    spin: null,
    decay: null,
    pulsation: null,
    visual: { type: 'asteroid', seed: rng.u32(), tint: rng.pick(TUNING.rubble.tint) },
  };
}

/** Period of a rock at distance `a`: Kepler's third law around both holes together, slowed down. */
function rubblePeriod([heavy, light]: Pair, a: number): number {
  const ratio = a / (heavy.orbit!.a + light.orbit!.a);
  return TUNING.rubble.slowdown * heavy.orbit!.period * ratio * Math.sqrt(ratio);
}

/** How far the holes reach from the centre, rings included. */
const reachOf = (holes: Pair): number =>
  Math.max(...holes.map((h) => h.orbit!.a + h.anchor!.ringRadius));

/** Something to swing around in the quiet lane, for the fixed layout. */
function addBoulder(d: Draft, rng: Rng, holes: Pair): void {
  const t = TUNING.fallback.boulder;
  const lane = entryLanes(d.radius)[0]!.offset;
  const a = Math.abs(lane) * t.orbit;
  const body = rock(d, rng, 'boulder', [t.radius, t.radius]);
  body.anchor = anchorFor('planet', body.radius);
  const orbit = { ...circular(a, 1, 0, d.dir), period: rubblePeriod(holes, a) };
  aimAtLane(d, rng, addBody(d, body, -1, orbit), lane, 1);
}

function addRubble(d: Draft, rng: Rng, holes: Pair, count: number): Clump[] {
  const t = TUNING.rubble;
  const a = reachOf(holes) + t.fromRings;
  const period = rubblePeriod(holes, a);
  const first = rng.range(0, TAU);
  return Array.from({ length: count }, (_, c) => {
    const angle = first + (TAU * c) / count + rng.range(-t.scatter, t.scatter);
    const rocks = rng.int(...t.rocks);
    for (let i = 0; i < rocks; i++) {
      const at = a + (i % 2 ? 1 : -1) * rng.range(...t.offset);
      const along = (i / (rocks - 1) - 0.5) * (t.length / a);
      const orbit = { ...circular(at, 1, angle + along, d.dir), period };
      addBody(d, rock(d, rng, 'rubble', t.rockRadius), -1, orbit);
    }
    return { a, angle, angVel: (d.dir * TAU) / period };
  });
}

/** The same arc for a ship that turns the other way. */
function mirrored(arc: HarvestArc): HarvestArc {
  const flip = <T extends { angle0: number }>(spot: T): T => ({
    ...spot,
    angle0: PI - spot.angle0,
  });
  return { ...arc, spots: arc.spots.map(flip), beyond: flip(arc.beyond) };
}

/**
 * Harvest arcs draw the figure-eight: fuel around the first hole, scrap around the second one, where
 * the ship turns the other way. Exotic matter waits where the two rings meet and in the rubble, snack
 * pods at the ends of the holes' innermost arcs. The rest goes along the chains.
 */
function addLoot(
  d: Draft,
  rng: Rng,
  { holes, order }: { holes: Pair; order: Pair },
  clumps: readonly Clump[],
): void {
  const t = TUNING.loot;
  const budget = lootBudget(d.p);
  const [heavy] = holes;
  const around = (h: BodySpec) => harvestArcs(d, rng, h, { least: t.innermost * h.radius });
  const first = around(order[0]);
  const second = around(order[1]).map(mirrored);
  fillArcs(d, first, { fuel: budget.fuel! * t.holeShare }, () => ['fuel']);
  fillArcs(d, second, { scrap: budget.scrap! * t.holeShare }, () => ['scrap']);

  // The rings meet where the figure-eight crosses itself: the most dangerous spot. It turns with the
  // pair. In the frame of the pair the heavy hole is on the +x side.
  if (budget.exotic) {
    const cross = heavy.orbit!.a - heavy.anchor!.ringRadius;
    const share = clumps.length ? t.crossShare : 1;
    const clears = (b: BodySpec) =>
      Math.abs(Math.abs(cross) - b.orbit!.a) > b.radius + SHIP_RADIUS_SU + t.clearance;
    addPickup(d, 'exotic', budget.exotic * share, {
      body: -1,
      r: holes.every(clears) ? Math.abs(cross) : 0,
      angle0: heavy.orbit!.dir * heavy.orbit!.meanAnomaly0 + (cross < 0 ? PI : 0),
      angVel: angularSpeed(heavy.orbit!),
    });
    for (const { a, angle, angVel } of clumps) {
      const amount = (budget.exotic * (1 - share)) / clumps.length;
      addPickup(d, 'exotic', amount, { body: -1, r: a, angle0: angle, angVel });
    }
  }

  const ends = [second[0], first[0]].filter((arc) => arc !== undefined);
  const [snacks, snack] = portions(budget.snacks!, 'snacks');
  addPrizes(
    d,
    ends,
    Array.from({ length: snacks }, () => ['snacks', snack] as const),
  );
}

/** Null when the stage has no room for the chains. With `bare` it does without them. */
function build(rng: Rng, p: GenParams, s: Shape, clumps: number, bare = false): SystemSpec | null {
  const t = TUNING;
  const d = createDraft(rng, p, 'binaryBlackHole', {
    radius: s.radius,
    palette: 'abyss',
    dir: s.dir,
  });
  const pair = addHoles(d, rng, s);
  const rubble = addRubble(d, rng, pair.holes, clumps);
  const edge = reachOf(pair.holes);
  const least = rubble.length ? edge + t.rubble.fromRings + t.rubble.offset[1] : edge;
  const chains = bare
    ? null
    : castChains(d, rng, {
        least: least + t.chainGap,
        cast: t.cast,
        classes: t.planets,
        outer: t.chains.outer,
        inner: t.chains.inner,
        gain: t.gain.chains / Math.max(1, p.node.boostFactor),
      });
  if (!chains && !bare) return null;
  if (!chains) addBoulder(d, rng, pair.holes);
  addLoot(d, rng, pair, rubble);
  if (chains) chainPickups(rng, d, chains, lootBudget(p));
  else sprinklePickups(rng, d, lootBudget(p));
  return finish(d);
}

/** True when a ship at par that does nothing in the centre lane slips between the holes. */
const middleIsOpen = (spec: SystemSpec, p: GenParams): boolean =>
  laneIsClear(spec, 1, parEntryW(p));

/** Best place for the coreward-running hole when the ship reaches the middle. */
function aimAngle(p: GenParams): number {
  const { angle, lead, leadUntil } = TUNING.aim;
  return angle + lead * Math.max(0, 1 - p.node.tier / leadUntil);
}

function generate(rng: Rng, p: GenParams): SystemSpec {
  const t = TUNING;
  const separation =
    lerp(...t.separation, p.node.tier) + rng.range(-t.separationSpread, t.separationSpread);
  const [least, most] = t.horizon;
  const roomiest = 1 - (most * 2 * t.ring) / separation;
  const ringGap = rng.range(Math.max(t.ringGap[0], roomiest), Math.max(t.ringGap[1], roomiest));
  const horizons = (separation * (1 - ringGap)) / t.ring;
  // Both horizons must stay within their range.
  const ratio = clamp(
    rng.range(t.leastRatio, 1),
    Math.max(t.leastRatio, least / (horizons - least), horizons / most - 1),
    1,
  );
  const shape: Shape = {
    radius: rng.range(...t.stageRadius),
    separation,
    ratio,
    ringGap,
    spin: rng.range(...t.spin),
    dir: rng.chance(0.5) ? 1 : -1,
    heavyFirst: rng.chance(0.5),
    aim: 0,
    wavelength: rng.range(...t.ripples.wavelength),
    deflectionDeg: rng.range(...t.ripples.deflectionDeg),
  };
  const clumps = rng.int(0, t.rubble.most);
  let last: SystemSpec | null = null;
  for (let i = 0; i < t.aim.tries; i++) {
    shape.aim = aimAngle(p) + rng.range(-t.aim.jitter, t.aim.jitter);
    const spec = build(rng.fork(i), p, shape, clumps);
    if (spec && middleIsOpen(spec, p)) return spec;
    last = spec ?? last;
  }
  return last ?? fallback(p);
}

const fallback = (p: GenParams): SystemSpec =>
  build(
    makeRng(p.node.seed),
    p,
    { ...TUNING.fallback, dir: 1, heavyFirst: true, aim: aimAngle(p) },
    0,
    true,
  )!;

export const binaryBlackHole: ArchetypeDef = {
  id: 'binaryBlackHole',
  generate,
  fallback,
};
