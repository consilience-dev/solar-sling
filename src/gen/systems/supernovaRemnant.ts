/**
 * The wreck of an exploded star: a tiny core, chains of ejecta knots and wrecked stations around it, and
 * shells of hot gas racing outward.
 *
 * The first shell is already on its way when the ship arrives. It brakes a ship that meets it head-on,
 * while a ship on a tether lets it wash over. The second one is born as a par ship reaches the core:
 * a ship on its way out catches up with it and is thrown forward.
 *
 * Everything turns the same way, a weak pulsar included. From the centre lane, pass the core on the
 * right (east) to go with it when the system turns counter-clockwise, on the left when clockwise.
 */
import type { Rng } from '@/contracts/core-api';
import type { BodySpec, HazardSpec, SystemSpec } from '@/contracts/system';
import { C_SU } from '@/contracts/units';
import { atan2, cosh, hypot, lerp, makeRng, PI, sinh, TAU } from '@/core';
import { type Cast, castBody, chainPickups } from './cast';
import { layChains } from './chains';
import { entryRapidities } from './checks';
import {
  addBody,
  aimBody,
  anchorFor,
  circular,
  createDraft,
  type Draft,
  finish,
  gainTarget,
  keplerBeta,
  type LooseBody,
  makeCompact,
  makePlanet,
  parEntryW,
  parTime,
  periodFor,
  planetName,
  sizeToPar,
  TABLES,
} from './kit';
import {
  between,
  corewardLine,
  laneOffset,
  outwardLine,
  pieces,
  plainRun,
  spinCoupling,
  stock,
  topUp,
  twinBeams,
} from './kit-g5';
import { lootBudget } from './pickups';
import { orbitBeta } from './rails';
import type { ArchetypeDef, GenParams } from './types';

const TUNING = {
  /** Rapidities of all moving bodies, in units of par times boost: more than elsewhere, because hazards rule out many lines. */
  gain: 3,
  /** At tier 0 and tier 1, each with some spread: high tiers are tighter. */
  radius: { calm: 510, tight: 470, spread: 25 },
  /** Clear space between the core's ring and the lowest chain ring. */
  coreGap: 4,
  /** What the explosion left behind. Planets are survivors, one or two of them among the inner places. */
  cast: { asteroid: 5, wreck: 2 } satisfies Cast,
  planets: [1, 2] as const,
  /** Every layout has at least this many bodies in its chains. */
  sureSlots: 9,
  tries: 4,
  coreMass: 1.4,
  pulsarChance: 0.6,
  /** A weak pulsar: short thin beams that guard only the core. */
  beam: {
    halfWidth: 0.08,
    innerRadius: 8,
    length: [85, 110] as const,
    angVel: [0.5, 0.9] as const,
    stunSeconds: 0.5,
  },
  spinGain: 0.25,
  shell: {
    /** Where the first front is on arrival, as a share of the stage radius. */
    start: [0.25, 0.4] as const,
    speed: [14, 22] as const,
    thickness: 18,
    /** Where a shell has thinned out, as a share of the stage radius: it covers the chains, not the gates. */
    reach: 0.64,
    heat: 0.35,
    /** Rapidity a par ship gains or loses when the shell hits it from behind or head-on, in par gains. */
    kickGain: 0.3,
    /** The second one starts when a par ship gets to the core, within these limits. */
    second: { delay: [-1, 3] as const, from: 12, to: 20 },
  },
  knots: { mass: 0.000001, tints: ['#c9886a', '#8fb7a8', '#d8a35c', '#a78bb8'] as const },
  planetClasses: ['rocky', 'lava', 'ice'] as const,
  beta1: 0.3,
  /** Time step for working out where the first shell pushes a ship, s. */
  pathStep: 0.05,
  /** For the fixed layout: stretched orbits spend most of their time far out and slow. */
  headroom: 1.8,
  belt: {
    halfWidth: 4,
    /** Clear space between the rocks and the neighbouring rings. */
    margin: 4,
    rocks: [7, 10] as const,
    rockRadius: [0.9, 1.8] as const,
  },
  /** Share of the scrap that marks the exit line. The rest is among the fragments. */
  exitScrap: 0.4,
  exitLineFrom: 60,
  fallback: {
    radius: 540,
    shellStart: 0.3,
    shellSpeeds: [18, 22],
    knots: [
      { a: 93, e: 0.18, at: 2.4 },
      { a: 93, e: 0.18, at: 2.4 + PI },
    ] as const,
    knotRadius: 2.5,
    beltAt: 145,
    rocks: 10,
    planet: { a: 238, angle: 2.9, radius: 3.2 },
  },
};

type Shell = Extract<HazardSpec, { kind: 'shell' }>;

function addShell(d: Draft, core: BodySpec, t0: number, speed: number): void {
  const s = TUNING.shell;
  const shell: Shell = {
    kind: 'shell',
    body: core.id,
    t0,
    speed,
    thickness: s.thickness,
    maxRadius: s.reach * d.radius,
    heat: s.heat,
    // Pushing along a proper velocity p = sinh w changes the rapidity by push / cosh w.
    kick: s.kickGain * d.p.dwPar * cosh(parEntryW(d.p)),
  };
  d.hazards.push(shell);
}

/** Both shells: the one that is already out there and the one that can be ridden. */
function addShells(d: Draft, core: BodySpec, start: number, speeds: number[], delay: number): void {
  const { second } = TUNING.shell;
  addShell(d, core, (-start * d.radius) / speeds[0]!, speeds[0]!);
  const atCore = parTime(d.p, d.radius) + delay;
  addShell(d, core, Math.min(second.to, Math.max(second.from, atCore)), speeds[1]!);
}

function addCore(d: Draft, rng: Rng, pulsar: boolean): BodySpec {
  const loose = makeCompact(rng, 'neutronStar', {
    name: d.name,
    mass: TUNING.coreMass,
    beams: pulsar,
    beamHalfAngle: TUNING.beam.halfWidth,
  });
  const minRadius = loose.anchor!.minRadius;
  const core = addBody(d, {
    ...loose,
    spin: pulsar
      ? spinCoupling(d.p, {
          r: minRadius,
          minRadius,
          zoneRadius: TABLES.compact.neutronSpinZone,
          gain: TUNING.spinGain * d.p.dwPar,
          sense: d.dir,
        })
      : null,
  });
  if (pulsar) {
    const b = TUNING.beam;
    d.hazards.push(
      twinBeams({
        body: core.id,
        halfWidth: b.halfWidth,
        innerRadius: b.innerRadius,
        length: rng.range(...b.length),
        angVel: d.dir * between(b.angVel, d.tier),
        phase0: rng.range(0, PI),
        stunSeconds: b.stunSeconds,
      }),
    );
  }
  return core;
}

function makeKnot(rng: Rng, name: string, radius: number): LooseBody {
  return {
    kind: 'asteroid',
    name,
    radius,
    mass: TUNING.knots.mass,
    collide: 'bounce',
    damage: TABLES.damage.planet,
    anchor: anchorFor('planet', radius),
    heat: null,
    scoop: null,
    spin: null,
    decay: null,
    pulsation: null,
    visual: { type: 'asteroid', seed: rng.u32(), tint: rng.pick(TUNING.knots.tints) },
  };
}

function addKnot(d: Draft, rng: Rng, o: KnotOpts): BodySpec {
  const index = d.bodies.filter((b) => b.kind === 'asteroid').length + 1;
  return addBody(d, makeKnot(rng, `${d.name} knot ${index}`, o.radius), -1, {
    a: o.a,
    e: o.e,
    argPeri: o.argPeri,
    meanAnomaly0: o.at,
    period: periodFor(o.a, keplerBeta(TUNING.beta1, TABLES.anchor.neutronStar.ringFloor, o.a)),
    dir: d.dir,
  });
}
interface KnotOpts {
  a: number;
  e: number;
  argPeri: number;
  /** Mean anomaly on arrival. */
  at: number;
  radius: number;
}

/** Fragments spread evenly round a circle, with places between them for exotic matter and scrap. */
function addFragments(
  d: Draft,
  rng: Rng,
  core: BodySpec,
  r: number,
  count: number,
  withScrap: boolean,
): void {
  const b = TUNING.belt;
  const budget = lootBudget(d.p);
  const slot = TAU / count;
  const angVel =
    (keplerBeta(TUNING.beta1, TABLES.anchor.neutronStar.ringFloor, r) * speedScale(d) * C_SU) / r;
  const first = rng.range(0, TAU);
  d.hazards.push({
    kind: 'belt',
    body: core.id,
    rRef: r,
    angVelRef: angVel,
    dir: d.dir,
    damage: 1,
    rocks: Array.from({ length: count }, (_, i) => ({
      r: r + rng.range(-b.halfWidth, b.halfWidth),
      angle0: first + slot * (i + rng.range(-0.2, 0.2)),
      radius: rng.range(...b.rockRadius),
    })),
  });
  const between = rng
    .shuffle(Array.from({ length: count }, (_, i) => first + slot * (i + 0.5)))
    .map((angle0) => ({ body: core.id, r, angle0, angVel: d.dir * angVel }));
  stock(d, 'exotic', budget.exotic ?? 0, between.slice(0, 1));
  if (!withScrap) return;
  const share = 1 - TUNING.exitScrap;
  const inBelt = between.slice(1, 1 + pieces(budget, 'scrap', share));
  stock(d, 'scrap', share * budget.scrap!, inBelt);
}

/** How much sizeToPar changed the speeds, read off the first orbiting body. */
function speedScale(d: Draft): number {
  const o = d.bodies.find((b) => b.orbit)!.orbit!;
  return orbitBeta(o) / keplerBeta(TUNING.beta1, TABLES.anchor.neutronStar.ringFloor, o.a);
}

/** Scrap leads from the core to an onward gate: ride a shell along it and the exit comes free. */
function addExitLine(d: Draft, rng: Rng): void {
  const budget = lootBudget(d.p);
  const bearing = d.p.exitBearings.length ? rng.pick(d.p.exitBearings) : 0;
  const share = TUNING.exitScrap;
  const spots = outwardLine(d, pieces(budget, 'scrap', share), bearing, TUNING.exitLineFrom);
  stock(d, 'scrap', share * budget.scrap!, spots);
}

/**
 * Times a planet for a par ship in an outer lane (-1 port, +1 starboard), like the kit's aimAtLane, but
 * along the path that the first shell leaves it: the kick moves a ship by more than a ring's width.
 */
function meetShoved(d: Draft, rng: Rng, planet: BodySpec, lane: 1 | -1): void {
  const { a } = planet.orbit!;
  const inward = -lane * rng.range(...TABLES.aim.offset) * planet.anchor!.ringRadius;
  const shell = d.hazards.find((h): h is Shell => h.kind === 'shell')!;
  const x0 = lane * laneOffset(d);
  const ship = { x: x0, y: TABLES.stage.entryInset - Math.sqrt(d.radius * d.radius - x0 * x0) };
  const p = { x: 0, y: sinh(parEntryW(d.p)) };
  const dt = TUNING.pathStep;
  let hit = false;
  let best = { miss: Number.POSITIVE_INFINITY, angle: 0, t: 0 };
  for (let t = 0; hypot(ship.x, ship.y) < d.radius; t += dt) {
    const r = hypot(ship.x, ship.y);
    if (!hit && Math.abs(r - shell.speed * (t - shell.t0)) <= shell.thickness / 2) {
      hit = true;
      p.x += (shell.kick * ship.x) / r;
      p.y += (shell.kick * ship.y) / r;
    }
    const x = ship.x + inward;
    const miss = hypot(x, ship.y) - a;
    if (miss < best.miss) best = { miss, angle: atan2(ship.y, x), t };
    if (miss <= 0) break;
    const slow = C_SU / Math.sqrt(1 + p.x * p.x + p.y * p.y);
    ship.x += p.x * slow * dt;
    ship.y += p.y * slow * dt;
  }
  aimBody(planet, best.angle, best.t);
}

/** The first shell takes a bite out of every line, so the orbiting bodies have to offer more. */
const orbiterTarget = (p: GenParams): number =>
  TUNING.headroom * gainTarget(p) + TUNING.shell.kickGain * p.dwPar;

function layOut(rng: Rng, p: GenParams): SystemSpec {
  const { tier } = p.node;
  const t = TUNING;
  const { calm, tight, spread } = t.radius;
  const d = createDraft(rng, p, 'supernovaRemnant', {
    radius: lerp(calm, tight, tier) + rng.range(-spread, spread),
  });
  const core = addCore(d, rng, rng.chance(t.pulsarChance));

  const places = rng.shuffle(Array.from({ length: t.sureSlots }, (_, i) => i));
  const planets = places.slice(0, rng.int(...t.planets));
  const chains = layChains(d, rng, {
    gain: TUNING.gain,
    least: core.anchor!.ringRadius + t.coreGap,
    make: (slot) => {
      const isPlanet = planets.includes(slot.index);
      const loose = castBody(d, rng, slot, isPlanet ? { planet: 1 } : t.cast, t.planetClasses);
      // Ejecta glow in the colours of the elements they are made of.
      if (loose.visual.type === 'asteroid') loose.visual.tint = rng.pick(t.knots.tints);
      return loose;
    },
  });
  if (!chains) return fallback(p);

  const speeds = [rng.range(...t.shell.speed), rng.range(...t.shell.speed)];
  addShells(d, core, rng.range(...t.shell.start), speeds, rng.range(...t.shell.second.delay));

  // Fragments circle close to the core where the chains leave them room.
  const half = t.belt.halfWidth + t.belt.rockRadius[1] + t.belt.margin;
  const from = core.anchor!.ringRadius;
  const to = Math.min(...chains.inner.map((b) => b.orbit!.a - b.anchor!.ringRadius));
  if (to - from >= 2 * half) {
    addFragments(d, rng, core, (from + to) / 2, rng.int(...t.belt.rocks), false);
  }

  addExitLine(d, rng);
  // This also adds what the exit line leaves over of the scrap.
  chainPickups(rng, d, chains, lootBudget(p));
  return finish(d);
}

/** Redraws until a ship without input drifts through: the lane check does not know that shells shove. */
function generate(rng: Rng, p: GenParams): SystemSpec {
  // Slow ships are shoved furthest, so the speeds from the slowest up to par are the ones to try.
  const speeds = entryRapidities(p).filter((w, i) => i % 2 === 0 && w <= parEntryW(p));
  const hurts = (s: SystemSpec) =>
    speeds.some((w) => plainRun({ ...s, pickups: [] }, p, 0, false, w).damageTaken > 0);
  let spec = layOut(rng.fork(0), p);
  for (let i = 1; i < TUNING.tries && hurts(spec); i++) {
    spec = layOut(rng.fork(i), p);
  }
  return spec;
}

function fallback(p: GenParams): SystemSpec {
  const f = TUNING.fallback;
  const rng = makeRng(p.node.seed);
  const d = createDraft(rng, p, 'supernovaRemnant', { radius: f.radius, dir: 1 });
  const core = addCore(d, rng, false);
  addShells(d, core, f.shellStart, f.shellSpeeds, 0);
  for (const k of f.knots) addKnot(d, rng, { ...k, argPeri: 0, radius: f.knotRadius });
  const { planet } = f;
  addBody(
    d,
    makePlanet(rng, { name: planetName(d.name, 0), class: 'rocky', radius: planet.radius }),
    -1,
    circular(
      planet.a,
      keplerBeta(TUNING.beta1, TABLES.anchor.neutronStar.ringFloor, planet.a),
      planet.angle,
      d.dir,
    ),
  );
  sizeToPar(d.bodies, orbiterTarget(p));
  meetShoved(d, makeRng(0), d.bodies.at(-1)!, -1);
  addFragments(d, makeRng(0), core, f.beltAt, f.rocks, true);
  addExitLine(d, rng);
  const budget = lootBudget(p);
  const snacks = corewardLine(d, pieces(budget, 'snacks'), d.bodies.at(-1));
  stock(d, 'snacks', budget.snacks!, snacks);
  topUp(rng, d);
  return finish(d);
}

export const supernovaRemnant: ArchetypeDef = { id: 'supernovaRemnant', generate, fallback };
