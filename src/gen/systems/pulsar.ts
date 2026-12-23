/**
 * A neutron star whose two beams sweep the inner system like the hand of a clock.
 *
 * The outer lanes run just outside the reach of the beams, so staying out is always safe and going in is
 * a choice. Beams, spin and planets all turn the same way: swinging in that sense gains speed and keeps
 * the ship in the gap between the beams, swinging against it loses speed and meets them head-on.
 * From the centre lane the gain is on the right (east) when the system turns counter-clockwise, and on
 * the left when it turns clockwise.
 */
import type { Rng } from '@/contracts/core-api';
import type { BodySpec, HazardSpec, SystemSpec } from '@/contracts/system';
import { ShipMode, type TransitState } from '@/contracts/transit';
import { C_SU, DT, SHIP_RADIUS_SU } from '@/contracts/units';
import { atan2, cos, hypot, lerp, makeRng, PI, sin, TAU, tanh, wrapPi } from '@/core';
import { transitSim } from '@/sim/transit';
import { laneHasSwing } from './checks';
import {
  addBody,
  anchorFor,
  circular,
  createDraft,
  type Draft,
  finish,
  gainTarget,
  keplerBeta,
  makeCompact,
  makePlanet,
  parEntryW,
  placeOrbits,
  planetName,
  sizeToPar,
  TABLES,
} from './kit';
import {
  beginnerGain,
  beginnerJitter,
  between,
  corewardLine,
  laneOffset,
  meetInLanes,
  movers,
  openPort,
  pieces,
  plainRun,
  shiftToLane,
  spinCoupling,
  stock,
  topUp,
  twinBeams,
} from './kit-g5';
import { lootBudget } from './pickups';
import type { ArchetypeDef, GenParams } from './types';

const TUNING = {
  /** Wide enough that the outer lanes pass outside even the shortest beam. */
  radius: [590, 645] as const,
  mass: [1.2, 2] as const,
  planets: { counts: [1, 2, 3], weights: [3, 3, 1] },
  /** Planets stay within this multiple of the outer lanes' offset, where ships pass. */
  planetReach: 1.3,
  /**
   * The planet that serves the default lane, in anchor rings: its orbit runs just inside the lane, and it
   * passes the ship this far from the lane. It then falls inward as they meet, before the ship is level with
   * the pulsar, so that a head-on swing leads across the stage and not back to the rim.
   */
  laneReach: [-0.3, -0.25] as const,
  laneOffset: [0.75, 0.9] as const,
  planetClasses: ['rocky', 'lava', 'desert', 'ice'] as const,
  /** Clear space between anchor rings at tier 0 and tier 1. */
  minGap: [14, 6] as const,
  spread: [0.95, 0.75] as const,
  /** Any speed works here: sizeToPar rescales it. */
  beta1: 0.2,
  /** Rapidity from half a turn at the anchor minimum, in units of the par gain. */
  spinGain: 0.5,
  headroom: 1.8,
  beam: {
    halfWidth: [0.1, 0.12] as const,
    innerRadius: 8,
    leastLength: 260,
    /** Space between the tip of a beam and the outer lanes. */
    laneGap: 5,
    /** Turning speed at tier 0 and tier 1, rad/s, with some spread: slow enough to fly behind a beam. */
    angVel: [0.24, 0.33] as const,
    angVelSpread: 0.06,
    stunSeconds: 0.8,
  },
  /** How the beams are timed: see openGate. */
  gate: {
    /** Rotation angles tried over half a turn. */
    phases: 36,
    /** Time between two looks at the beams, s and ticks. */
    step: 0.05,
    stepTicks: 6,
    /** Extra width given to the beams, rad: covers what happens between two looks. */
    margin: 0.02,
    longestSweep: 3.5,
    /** The flights begin this far below the centre, in lane offsets: before the first planet is in reach. */
    startAt: 0.75,
    /** The ship reaches for the pulsar from this distance, in its anchor rings. */
    pressAt: 2,
    /** Longest flight from planet to pulsar, ticks. */
    longestFlight: 2400,
    /** Layouts tried, unless one has this much room before that. */
    tries: 5,
    enoughRoom: 5,
    /** Time between two tested moments to let go of the planet. */
    releaseTicks: 3,
  },
  magnetar: {
    regions: ['cmz', 'nuclearCluster'] as readonly string[],
    chance: 0.4,
    heatRadius: 16,
    halfWidth: [0.13, 0.16] as const,
    /** Magnetars turn slowly. The result stays above the slowest allowed beam. */
    slowdown: 0.75,
    leastAngVel: 0.18,
  },
  /** Exotic matter circles just outside the spin zone (20 su), in the path of the beams. */
  exotic: { r: [24, 30] as const, angVel: 0.15 },
  /** Snack pods move into the spin zone more often as the tier rises. */
  snack: { r: 15, angVel: 0.2, riskyChance: [0.15, 0.65] as const },
  fallback: {
    radius: 620,
    orbits: [105, 271] as const,
    angles: [2.4, -0.7] as const,
    radii: [2.6, 3.2] as const,
    classes: ['lava', 'ice'] as const,
    /** The fastest beams for the tier leave the widest gate in this layout. */
    size: 1,
  },
};

function addPulsar(d: Draft, rng: Rng, size: number, magnetar: boolean): BodySpec {
  const { p } = d;
  const m = TUNING.magnetar;
  const b = TUNING.beam;
  const halfWidth = between(magnetar ? m.halfWidth : b.halfWidth, size);
  const loose = makeCompact(rng, 'neutronStar', {
    name: d.name,
    mass: between(TUNING.mass, size),
    beamHalfAngle: halfWidth,
    magnetar,
  });
  const star = addBody(d, {
    ...loose,
    heat: magnetar ? { ...loose.heat!, radius: m.heatRadius } : loose.heat,
    spin: spinCoupling(p, {
      r: loose.anchor!.minRadius,
      minRadius: loose.anchor!.minRadius,
      zoneRadius: TABLES.compact.neutronSpinZone,
      gain: TUNING.spinGain * p.dwPar,
      sense: d.dir,
    }),
  });
  const usual = between(b.angVel, d.tier) + lerp(-b.angVelSpread, b.angVelSpread, size);
  const angVel = magnetar ? Math.max(m.leastAngVel, usual * m.slowdown) : usual;
  d.hazards.push(
    twinBeams({
      body: star.id,
      halfWidth,
      innerRadius: b.innerRadius,
      length: Math.max(b.leastLength, laneOffset(d) - b.laneGap),
      angVel: d.dir * angVel,
      phase0: 0,
      stunSeconds: b.stunSeconds,
    }),
  );
  return star;
}

type Beam = Extract<HazardSpec, { kind: 'beam' }>;

/** The rotation angles tried for the beams, over half a turn. */
const phaseAt = (i: number): number => (PI * i) / TUNING.gate.phases;

/** Watches a flight and keeps, for every rotation angle, whether the beams have missed the ship so far. */
class Track {
  constructor(
    private readonly beam: Beam,
    readonly clear: boolean[] = new Array<boolean>(TUNING.gate.phases).fill(true),
  ) {}

  copy(): Track {
    return new Track(this.beam, [...this.clear]);
  }

  add(x: number, y: number, t: number): void {
    const { beam } = this;
    const r = hypot(x, y);
    if (r > beam.length + SHIP_RADIUS_SU || r < beam.innerRadius) return;
    const reach = beam.halfWidth + SHIP_RADIUS_SU / r + TUNING.gate.margin;
    const angle = atan2(y, x) - beam.angVel * t;
    // Rotation angles that would put a beam here. They repeat every half turn, because there are two beams.
    const { phases } = TUNING.gate;
    const last = Math.floor(((angle + reach) * phases) / PI);
    for (let i = Math.ceil(((angle - reach) * phases) / PI); i <= last; i++) {
      this.clear[((i % phases) + phases) % phases] = false;
    }
  }

  /** The straight flight of a ship let go now, until it is out of reach. */
  addExit(s: TransitState): void {
    const speed = C_SU * tanh(s.w);
    const dx = speed * sin(s.bearing);
    const dy = speed * cos(s.bearing);
    const seconds = (2 * this.beam.length) / speed;
    for (let t = 0; t < seconds; t += TUNING.gate.step) {
      this.add(s.x + dx * t, s.y + dy * t, s.t + t);
    }
  }
}

/** What can follow when the first planet is let go at one moment. Null: no good end, whatever the beams do. */
interface Release {
  /** Straight out of the system. */
  out: Track | null;
  /** By way of the pulsar, for its releases in order. */
  swung: (Track | null)[];
}

/**
 * Times the beams for the line that this stage is built around: meet the first planet head-on, swing the
 * pulsar with its spin and leave in the gap between two beams. All releases from planet and pulsar are
 * flown without beams. Then the beams get the rotation angle that leaves the most room, which is returned:
 * the number of moments to let go of the planet that lead to a good exit, forgiving at the pulsar.
 */
function openGate(p: GenParams, spec: SystemSpec): number {
  const beam = spec.hazards.find((h): h is Beam => h.kind === 'beam')!;
  const releases = flyReleases(p, spec, beam);
  let best = -1;
  for (let i = 0; i < TUNING.gate.phases; i++) {
    const open = (track: Track | null) => track?.clear[i] === true;
    const room = releases.filter((r) => open(r.out) || r.swung.map(open).some(isSteady)).length;
    if (room <= best) continue;
    best = room;
    beam.phase0 = wrapPi(phaseAt(i));
  }
  return best;
}

/** Good, and still good when a careful beginner lets go early or late. */
const isSteady = (good: boolean, i: number, all: readonly boolean[]): boolean =>
  good && all[i - 1] === true && all[i + 1] === true;

function flyReleases(p: GenParams, system: SystemSpec, beam: Beam): Release[] {
  const { gate } = TUNING;
  const { ship, run } = p.balance;
  // Beams are left out, and pickups only take time.
  const spec = { ...system, hazards: [], pickups: [] };
  const entryLane = spec.entryLanes[0]!;
  const entry = { lane: 0, w: parEntryW(p) };
  const need = entry.w + beginnerGain(p);
  const ring = spec.bodies[beam.body]!.anchor!.ringRadius;

  const held = (s: TransitState) => s.mode === ShipMode.Tethered && s.tSweep < gate.longestSweep;
  const fly = (s: TransitState, anchor: boolean, track: Track, ticks: number) => {
    for (let i = 0; i < ticks && !s.outcome; i++) {
      transitSim.step(s, { anchor, steer: 0, boost: false });
      if (s.tick % gate.stepTicks === 0) track.add(s.x, s.y, s.t);
    }
  };
  const exit = (s: TransitState, track: Track): Track | null => {
    // A tethered state already shows the speed and direction that letting go would give.
    if (s.w < need || Math.abs(s.bearing) > run.maxExitBearing) return null;
    const way = track.copy();
    way.addExit(s);
    return way;
  };

  const releases: Release[] = [];
  const s = transitSim.create(spec, entry, ship, { ...run.start }, p.balance);
  // Nothing happens on the first part of the way in.
  const skipped = Math.floor((gate.startAt * entryLane.offset - s.y) / (C_SU * tanh(s.w)) / DT);
  s.tick += skipped;
  s.t += skipped * DT;
  s.y += skipped * DT * C_SU * tanh(s.w);
  const inbound = new Track(beam);
  while (!s.outcome && !held(s)) fly(s, true, inbound, 1);
  for (; held(s); fly(s, true, inbound, gate.releaseTicks)) {
    const release: Release = { out: exit(s, inbound), swung: [] };
    releases.push(release);
    // Most releases fly past the pulsar: only the others are worth a flight.
    if (Math.abs(s.x * cos(s.bearing) - s.y * sin(s.bearing)) > ring) continue;
    const next = transitSim.clone(s);
    const track = inbound.copy();
    const atPulsar = () => next.mode === ShipMode.Tethered && next.tBody === beam.body;
    for (let i = 0; i < gate.longestFlight && !next.outcome && !atPulsar(); i++) {
      fly(next, hypot(next.x, next.y) < gate.pressAt * ring, track, 1);
    }
    if (!atPulsar()) continue;
    for (; held(next); fly(next, true, track, beginnerJitter(p))) {
      release.swung.push(exit(next, track));
    }
  }
  return releases;
}

/** The beams put most lines out of reach at any moment, so each planet has to be worth the trip. */
const planetTarget = (p: GenParams): number => TUNING.headroom * gainTarget(p);

function addLoot(d: Draft, rng: Rng, star: BodySpec, risky: boolean): void {
  const { exotic, snack } = TUNING;
  const budget = lootBudget(d.p);
  stock(d, 'exotic', budget.exotic ?? 0, [
    {
      body: star.id,
      r: rng.range(...exotic.r),
      angle0: rng.range(0, TAU),
      angVel: d.dir * exotic.angVel,
    },
  ]);
  const count = pieces(budget, 'snacks');
  const close = Array.from({ length: count }, (_, i) => ({
    body: star.id,
    r: snack.r,
    angle0: (TAU * i) / count,
    angVel: d.dir * snack.angVel,
  }));
  const open = corewardLine(d, count, movers(rng, d)[0]);
  stock(d, 'snacks', budget.snacks ?? 0, risky ? close : open);
  topUp(rng, d);
}

function layOut(rng: Rng, p: GenParams, magnetar: boolean): SystemSpec {
  const { tier } = p.node;
  const t = TUNING;
  const count = t.planets.counts[rng.weighted(t.planets.weights)]!;
  const d = createDraft(rng, p, 'pulsar', {
    radius: rng.range(...t.radius),
    // The default lane is the port one, and there bodies come toward the ship only this way round.
    dir: 1,
  });
  const star = addPulsar(d, rng, rng.float(), magnetar);

  const radii = Array.from({ length: count }, () => rng.range(...TABLES.planet.rockyRadius));
  const rings = radii.map((r) => anchorFor('planet', r).ringRadius);
  const room = {
    inner: star.anchor!.ringRadius,
    outer: t.planetReach * laneOffset(d),
    minGap: between(t.minGap, tier),
  };
  const spread = between(t.spread, tier);
  const orbits = placeOrbits(rng, { ...room, count, spread, rings });
  shiftToLane(d, orbits, rings, { ...room, reach: t.laneReach });
  const planets = orbits.map((a, i) =>
    addBody(
      d,
      makePlanet(rng, {
        name: planetName(d.name, i),
        class: rng.pick(t.planetClasses),
        radius: radii[i]!,
      }),
      -1,
      circular(a, keplerBeta(t.beta1, orbits[0]!, a), rng.range(0, TAU), d.dir),
    ),
  );
  sizeToPar(d.bodies, planetTarget(p));
  meetInLanes(d, rng, planets, t.laneOffset);
  addLoot(d, rng, star, rng.chance(between(t.snack.riskyChance, tier)));
  return finish(d);
}

const isFair = (spec: SystemSpec, p: GenParams): boolean =>
  laneHasSwing(spec, 0, parEntryW(p)) &&
  openPort(spec, p) &&
  spec.entryLanes.every((_, lane) => plainRun(spec, p, lane, true).outcome === 'exited');

function generate(rng: Rng, p: GenParams): SystemSpec {
  const { regions, chance } = TUNING.magnetar;
  const magnetar = regions.includes(p.node.region) && rng.chance(chance);
  let best = { spec: layOut(rng.fork(0), p, magnetar), room: -1 };
  for (let i = 1; i <= TUNING.gate.tries && best.room < TUNING.gate.enoughRoom; i++) {
    const spec = layOut(rng.fork(i), p, magnetar);
    const room = openGate(p, spec);
    if (room > best.room && isFair(spec, p)) best = { spec, room };
  }
  return best.spec;
}

function fallback(p: GenParams): SystemSpec {
  const f = TUNING.fallback;
  const rng = makeRng(p.node.seed);
  const d = createDraft(rng, p, 'pulsar', { radius: f.radius, dir: 1 });
  const star = addPulsar(d, rng, f.size, false);
  f.orbits.forEach((a, i) => {
    addBody(
      d,
      makePlanet(rng, { name: planetName(d.name, i), class: f.classes[i]!, radius: f.radii[i]! }),
      -1,
      circular(a, keplerBeta(TUNING.beta1, f.orbits[0], a), f.angles[i]!, d.dir),
    );
  });
  sizeToPar(d.bodies, planetTarget(p));
  meetInLanes(d, makeRng(0), d.bodies.slice(-1), TUNING.laneOffset);
  addLoot(d, rng, star, false);
  const spec = finish(d);
  openGate(p, spec);
  return spec;
}

export const pulsar: ArchetypeDef = { id: 'pulsar', generate, fallback };
