/**
 * Two black holes whirling around each other. Everything that matters turns with the pair:
 *
 * - The safe line: from the centre lane, one swing around the hole that is running coreward.
 * - The expert line: a figure-eight, around one hole and then around the other the opposite way.
 * - The way out: both outer lanes pass far outside the holes' anchor rings. In the port lane a boulder
 *   with an anchor of its own waits, to turn back toward the holes for those who dare.
 *
 * When everything turns counter-clockwise the east side gains speed and the west side loses it.
 */
import type { Rng } from '@/contracts/core-api';
import type { BodySpec, SystemSpec } from '@/contracts/system';
import { SHIP_RADIUS_SU } from '@/contracts/units';
import { atan2, atanh, clamp, cos, hypot, lerp, makeRng, PI, sin, TAU } from '@/core';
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
  gainTarget,
  type LooseBody,
  makeBarycentre,
  makeCompact,
  parEntryW,
  parTime,
  sizeToPar,
  starName,
  TABLES,
} from './kit';
import { angularSpeed, portions, rippleDeflection } from './kit-g6';
import { addPickup, lootBudget, trailSpots } from './pickups';
import type { ArchetypeDef, GenParams } from './types';

const TUNING = {
  stageRadius: [520, 620] as const,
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
  disk: 4,
  massPerHorizon: 5,
  spin: [0.5, 0.9] as const,
  /** Top speed of the lighter hole at tier 0 and tier 1. */
  topBeta: [0.4, 0.45] as const,
  /** Where the coreward-running hole is when a par ship reaches the middle, rad past due east.
   *  An eighth of a turn early leaves the middle open and gives the largest gain that is still safe. */
  aim: { angle: -PI / 4, jitter: 0.25, tries: 6 },
  ripples: { wavelength: [90, 140] as const, deflectionDeg: [2.3, 3.7] as const },
  rubble: {
    most: 2,
    /** Orbit, clear of the holes on the inside and of the outer lanes on the outside. */
    fromRings: 30,
    fromLane: 45,
    /** Kepler would send rubble round at half the speed of light, too fast to dodge. This stretches its period. */
    slowdown: 2.2,
    rocks: [3, 5] as const,
    rockRadius: [1.4, 2.6] as const,
    /** Rocks sit this far inside or outside the pickup they guard. */
    offset: [8, 14] as const,
    /** Length of a clump along its orbit, su. */
    length: 34,
    tint: ['#8d7f96', '#a08672', '#74808f'] as const,
  },
  boulder: {
    radius: [3.4, 4.6] as const,
    /** Orbit as a multiple of the lane's distance from the centre. */
    orbit: [1.12, 1.3] as const,
  },
  loot: {
    /** Radius of the figure-eight's loops, as a share of the ring. */
    loop: 0.62,
    clearance: 1.5,
    trailStep: 19,
    trailStart: 20,
  },
  fallback: {
    radius: 570,
    separation: 82,
    ratio: 0.8,
    ringGap: 0.03,
    spin: 0.7,
    wavelength: 115,
    deflectionDeg: 3,
    /** Just inside the lane: the ring crosses it, the boulder itself never does. */
    boulderOrbit: 0.97,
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
  /** Boulder orbit as a multiple of the outer lane's distance from the centre. */
  boulderOrbit: number;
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

/** The buoy at the barycentre, the two holes at their right speed and phase, and the ripples. */
function addHoles(d: Draft, rng: Rng, s: Shape): [BodySpec, BodySpec] {
  const { p } = d;
  const buoy = addBody(d, makeBarycentre(rng, `${d.name} buoy`));
  const horizons = (s.separation * (1 - s.ringGap)) / TUNING.ring;
  const heavy = horizons / (1 + s.ratio);
  const top = lerp(...TUNING.topBeta, d.tier);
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
  sizeToPar(d.bodies, Math.min(gainTarget(p), atanh(top) + atanh(s.ratio * top)));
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
  return holes;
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
function rubblePeriod([heavy, light]: readonly [BodySpec, BodySpec], a: number): number {
  const ratio = a / (heavy.orbit!.a + light.orbit!.a);
  return TUNING.rubble.slowdown * heavy.orbit!.period * ratio * Math.sqrt(ratio);
}

/** Something to swing around for a ship that takes the quiet lane, which is the default one. */
function addBoulder(d: Draft, rng: Rng, holes: readonly [BodySpec, BodySpec], share: number): void {
  const t = TUNING.boulder;
  const lane = entryLanes(d.radius)[0]!.offset;
  const a = Math.abs(lane) * share;
  const body = rock(d, rng, 'boulder', t.radius);
  body.anchor = anchorFor('planet', body.radius);
  const orbit = { ...circular(a, 1, 0, d.dir), period: rubblePeriod(holes, a) };
  aimAtLane(d, rng, addBody(d, body, -1, orbit), lane, share < 1 || rng.chance(0.5) ? 1 : -1);
}

function addRubble(
  d: Draft,
  rng: Rng,
  holes: readonly [BodySpec, BodySpec],
  count: number,
): Clump[] {
  const t = TUNING.rubble;
  const [, light] = holes;
  const inner = light.orbit!.a + light.anchor!.ringRadius + t.fromRings;
  const outer = TABLES.stage.laneOffset * d.radius - t.fromLane;
  if (inner > outer) return [];
  const a = rng.range(inner, outer);
  const period = rubblePeriod(holes, a);
  const first = rng.range(0, TAU);
  return Array.from({ length: count }, (_, c) => {
    const angle = first + (TAU * c) / count + rng.range(-0.5, 0.5);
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

/** Scrap and exotic matter turn with the pair and draw the figure-eight. Fuel marks the way out. */
function addLoot(d: Draft, rng: Rng, holes: readonly [BodySpec, BodySpec], clumps: Clump[]): void {
  const t = TUNING.loot;
  const budget = lootBudget(d.p);
  const [heavy, light] = holes;
  const angVel = angularSpeed(heavy.orbit!);
  // In the frame of the pair, with the heavy hole on the +x side.
  const zero = heavy.orbit!.dir * heavy.orbit!.meanAnomaly0;
  const clears = (b: BodySpec, r: number) =>
    Math.abs(r - b.orbit!.a) > b.radius + SHIP_RADIUS_SU + t.clearance;
  const free = (x: number, y: number) => holes.every((h) => clears(h, hypot(x, y)));
  const turning = (kind: 'scrap' | 'exotic' | 'snacks', amount: number, x: number, y: number) =>
    addPickup(d, kind, amount, { body: -1, r: hypot(x, y), angle0: zero + atan2(y, x), angVel });

  const loop: Array<[number, number]> = [];
  for (const [h, side] of [
    [heavy, 1],
    [light, -1],
  ] as const) {
    const r = t.loop * h.anchor!.ringRadius;
    for (let i = -6; i <= 6; i++) {
      const x = side * (h.orbit!.a + r * cos((i * PI) / 7));
      const y = r * sin((i * PI) / 7);
      if (free(x, y)) loop.push([x, y]);
    }
  }
  const [scraps, scrap] = portions(budget.scrap!, 'scrap');
  for (let i = 0; i < scraps; i++) {
    const [x, y] = loop[Math.floor(((i + 0.5) * loop.length) / scraps)]!;
    turning('scrap', scrap, x, y);
  }

  // The rings meet where the figure-eight crosses itself: the richest and most dangerous spot.
  const cross = heavy.orbit!.a - heavy.anchor!.ringRadius;
  const share = clumps.length ? 0.5 : 1;
  if (budget.exotic) {
    turning('exotic', budget.exotic * share, free(cross, 0) ? cross : 0, 0);
    for (const c of clumps) {
      addPickup(d, 'exotic', (budget.exotic * (1 - share)) / clumps.length, {
        body: -1,
        r: c.a,
        angle0: c.angle,
        angVel: c.angVel,
      });
    }
  }

  // Lines running coreward from the outside of the hole that runs coreward.
  const reach = light.orbit!.a + light.anchor!.ringRadius * t.loop;
  const y0 = reach + t.trailStart;
  const [fuels, fuel] = portions(budget.fuel!, 'fuel');
  const [snacks, snack] = portions(budget.snacks!, 'snacks');
  const count = fuels + snacks;
  const line = trailSpots(d.dir * reach, y0, t.trailStep, 2 * count)
    .filter(({ r }) => d.bodies.every((b) => !b.orbit || clears(b, r)))
    .slice(0, count);
  line.forEach((spot, i) => {
    if (i < fuels) addPickup(d, 'fuel', fuel, spot);
    else addPickup(d, 'snacks', snack, spot);
  });
  if (rng.chance(TABLES.loot.hullChance)) addPickup(d, 'hull', TABLES.loot.hull, line[0]!);
}

function build(rng: Rng, p: GenParams, s: Shape, clumps: number): SystemSpec {
  const d = createDraft(rng, p, 'binaryBlackHole', {
    radius: s.radius,
    palette: 'abyss',
    dir: s.dir,
  });
  const holes = addHoles(d, rng, s);
  addBoulder(d, rng, holes, s.boulderOrbit);
  addLoot(d, rng, holes, addRubble(d, rng, holes, clumps));
  return finish(d);
}

/** True when a ship at par that does nothing in the centre lane slips between the holes. */
const middleIsOpen = (spec: SystemSpec, p: GenParams): boolean =>
  laneIsClear(spec, 1, parEntryW(p));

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
    boulderOrbit: rng.range(...t.boulder.orbit),
  };
  const clumps = rng.int(0, t.rubble.most);
  let spec: SystemSpec;
  let tries = 0;
  do {
    shape.aim = t.aim.angle + rng.range(-t.aim.jitter, t.aim.jitter);
    spec = build(rng.fork(tries), p, shape, clumps);
  } while (!middleIsOpen(spec, p) && ++tries < t.aim.tries);
  return spec;
}

export const binaryBlackHole: ArchetypeDef = {
  id: 'binaryBlackHole',
  generate,
  fallback: (p) =>
    build(
      makeRng(p.node.seed),
      p,
      { ...TUNING.fallback, dir: 1, heavyFirst: true, aim: TUNING.aim.angle },
      0,
    ),
};
