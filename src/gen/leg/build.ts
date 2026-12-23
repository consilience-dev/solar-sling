import type { BalanceConfig } from '@/contracts/balance';
import type { Rng } from '@/contracts/core-api';
import type { CruiseHazard, CruisePickup, LegDestination } from '@/contracts/cruise';
import type { RegionId } from '@/contracts/galaxy';
import type { Vec3 } from '@/contracts/math';
import { cos, cosh, hypot, lerp, sin, TAU } from '@/core/dmath';
import { Course, type Gap, isInside, type Landmark, type LandmarkKind } from './course';
import { crossTime, hitTime, isDrifting, laneTime, meetTime, pacedSpeedAt, speedAt } from './drift';
import { distance, distanceToSegment, minus, mix, offset, unit } from './lines';
import { longestQuiet, MAX_QUIET } from './rhythm';
import { REGION_COURSE, type RogueBody } from './tables';

type Span = readonly [number, number];

const TUNING = {
  tries: 60,
  restarts: 12,
  rounds: 8,
  /** Places as fractions of the leg, and how many of them. */
  field: [0.09, 0.73] as Span,
  maxPlaces: 7,
  /** Places away from every direct route, as many as fit. */
  detours: [1, 2] as Span,

  /** Half width of each kind of place, cu. */
  radius: {
    nebula: [280, 400],
    asteroids: [280, 420],
    rogue: [280, 360],
    wreck: [230, 300],
    pulsar: [260, 340],
  } as Record<LandmarkKind, Span>,
  /** Half length of a place, as a share of the leg, so that crossing one takes as long on every leg. */
  depth: [0.045, 0.065] as Span,

  /** Every direct route crosses one place around each of these planes. */
  stages: [
    [0.16, 0.3],
    [0.42, 0.62],
  ] as Span[],
  /** How far the middle of a place lies off the direct route, as a share of its radius. */
  onRouteOffset: 0.7,
  /** A route within this share of the radius from the middle of a place crosses it. */
  crossing: 0.8,
  /** Odds that a place is put between two routes, to take in both. */
  between: 0.6,
  /** Rocks or clouds right on a direct route in each of its places, at tier 0 and tier 1. */
  blockers: {
    count: [1, 5] as Span,
    /** How far they lie off the route at most, cu. */
    off: 20,
    radius: [26, 54] as Span,
  },
  /**
   * What a ship meets that never steers, whether its nose points where it left the system or straight at its
   * destination: at least one rock, but no row of them that takes a full hull on one flight.
   */
  straight: {
    /** Most hits on a straight line, on the first leg of a run and on every other. */
    most: { first: 2, later: 3 },
    /** Speeds at which the first leg is checked, as shares of the par rapidity. */
    paces: [0.7, 0.85, 1, 1.15, 1.3],
    /** Rocks count as this much bigger in that check, because no way is quite straight, cu. */
    margin: 25,
    /** A hit slows the ship, so the next rock comes later than on paper: this share of the safe time counts. */
    safeShare: 0.75,
    /** Where a rock stands in a way that would else be free, as a share of the leg. */
    at: [0.12, 0.7] as Span,
    /** How far off the line it is at most, as a share of its radius. */
    off: 0.5,
    radius: [26, 46] as Span,
  },
  detour: {
    at: [0.2, 0.6] as Span,
    /** Distance from every direct route, cu. */
    away: [420, 1250] as Span,
    /** Greatest height above or below the galactic plane, cu. */
    maxHeight: 850,
    /** Steepest way there and back, sideways per cu ahead. */
    maxSlope: 0.5,
  },
  /** Free space between two places, cu. */
  placeRoom: 60,

  gap: {
    /** Width in dodge distances at tier 0 and tier 1. The promise is at least 2.5. */
    dodges: [3, 2.5] as Span,
    /** Gap off the middle of the place, as a share of its radius: least and most at tier 1. */
    off: [0.3, 0.6] as Span,
    /** Free space between the gap and the direct route at the middle of the place, cu. */
    offRoute: 25,
    /** Tilt of the gap against the straight way, rad. */
    tilt: 0.16,
    /** Gap beyond the place at both ends, cu. */
    lead: 60,
    wisps: [4, 4] as Span,
    /** Part of the gap that is marked. */
    marked: 0.85,
    /** Sideways step from the first gap of a route to its second, in dodge distances: no two are in line. */
    step: [2, 4] as Span,
    /** Way from the end of the first gap to the start of the second, s on the player's clock. */
    apart: [2.5, 4] as Span,
  },
  /**
   * Rocks that drift right across a marked gap while a par ship is in it. The gap is the best way through, not a
   * free one: whoever follows its lights has to look up and steer or dodge.
   */
  crossers: {
    /** Per gap, at tier 0 and tier 1. */
    count: [2, 4] as Span,
    radius: [18, 28] as Span,
    /** Across the gap, cu/s at tier 0. Tier 1 adds `tierBoost` of it. */
    speed: [34, 48] as Span,
    tierBoost: 1,
    /** Part of the gap where they cross, one after the other. */
    along: [0.15, 0.9] as Span,
    /** How far from the middle of the gap they pass a par ship, as a share of the gap's radius. */
    off: 0.3,
    /** Free space to a body for as long as they are near the gap, cu, and how long that is, s. */
    bodyRoom: 15,
    near: 3,
  },

  hazards: {
    /** Hazards per 1,000 cu at tier 0 and tier 1. */
    density: [5.5, 15.5] as Span,
    jitter: 2,
    /** Share of rocks scattered between the places. */
    loose: 0.25,
    looseReach: 350,
    /** How many hazards each kind of place asks for, relative to the others. */
    share: { nebula: 1.6, asteroids: 4, rogue: 2, wreck: 2, pulsar: 2 } as Record<
      LandmarkKind,
      number
    >,
    /** Rocks an asteroid field has at the very least at tier 0 and tier 1, or it would not look like one. */
    fieldRocks: [6, 10] as Span,
  },
  drift: {
    /** Share of all hazards that move, at tier 0 and tier 1. */
    share: [0.2, 0.5] as Span,
    /** cu/s at tier 0. Tier 1 doubles it. */
    speed: [14, 40] as Span,
    tierBoost: 1,
    /** Motion along the leg, as a share of the motion across it. */
    along: 0.2,
  },

  rock: {
    radius: {
      nebula: [16, 32],
      asteroids: [18, 58],
      rogue: [20, 42],
      wreck: [18, 48],
      pulsar: [16, 34],
    } as Record<LandmarkKind, Span>,
    looseRadius: [24, 52] as Span,
    damage: 1,
  },
  cloud: {
    radius: [90, 150] as Span,
    /** Most hazards of a nebula are clouds, the rest rocks hidden among them. */
    share: 0.75,
    /** Heat gathered by crossing a cloud through its middle at par speed. 1 costs a hull pip, so one cloud is safe and two in a row are not. */
    heat: [0.55, 0.95] as Span,
    /** Rapidity lost by crossing a dark cloud through its middle at par speed. */
    dragDw: [0.03, 0.07] as Span,
  },
  body: {
    radius: { planet: [55, 100], brownDwarf: [75, 115], neutronStar: [30, 44] } as Record<
      RogueBody,
      Span
    >,
    damage: { planet: 1, brownDwarf: 1, neutronStar: 2 } as Record<RogueBody, number>,
    dw: { planet: [0.05, 0.09], brownDwarf: [0.05, 0.09], neutronStar: [0.09, 0.12] } as Record<
      RogueBody,
      Span
    >,
    /** Width of the flyby ring outside the surface, cu. */
    ring: [55, 85] as Span,
    /** Free space between the surface and the gap, cu. */
    besideGap: [4, 26] as Span,
    planetShare: 0.6,
  },
  /** Lone rogue bodies beside the direct routes, one by one. Flying through their ring gives speed. */
  flyby: {
    least: 2,
    /** Between the two places of a route, and after the second. */
    at: [
      [0.33, 0.41],
      [0.68, 0.73],
    ] as Span[],
    radius: [34, 70] as Span,
    ring: [55, 80] as Span,
    dw: [0.05, 0.1] as Span,
    /** Free space between the ring and the direct route, cu: it takes a small turn to collect one. */
    besideRoute: [10, 60] as Span,
  },
  /** Lights that lead from the start into the first gap. */
  opening: { at: [0.028, 0.055, 0.082] },
  /** What fills the quiet stretches of a route: mostly crossing rocks, now and then pads. */
  filler: {
    off: [30, 130] as Span,
    pads: 2,
    /** One filler in this many is a pair of pads. */
    padEvery: 4,
    padStep: 60,
    rockOff: [40, 110] as Span,
    rockRadius: [18, 36] as Span,
    rounds: 24,
  },
  /** Half of all legs have one snack pod, guarded like the exotic matter. It repairs a hull pip. */
  snackOdds: 0.5,
  /**
   * The two great finds of a leg: its one piece of exotic matter and, on some legs, a snack pod. They lie off
   * the gap of a place that a direct route crosses.
   */
  treasure: {
    amount: 1,
    outsideGap: [50, 130] as Span,
    /** Drifting rocks around it at tier 0 and tier 1, and how far off they are, surface to pickup, cu. */
    guards: [2, 5] as Span,
    guardGap: [36, 90] as Span,
    /** Steepest way there, and from there back to the rings, sideways per cu ahead. */
    maxSlope: [0.55, 0.45] as Span,
    /** Free space to the nearest dust cloud, cu. */
    cloudRoom: 60,
    guardRadius: [20, 38] as Span,
    tries: 40,
  },
  /** Rocks in a row, each one dodge from the last: smashing one sets up the next. */
  chain: {
    fromTier: 0.3,
    pieces: [3, 4] as Span,
    radius: [10, 15] as Span,
    step: [85, 110] as Span,
    bend: 0.6,
  },

  prizes: {
    maxBlooms: 1,
    boost: 1,
    scrap: 5,
    /** How far prizes lie beyond the edge of the gap, cu: out of the lane, in among the rocks, and back. */
    outsideGap: [35, 120] as Span,
    /** Part of the gap that has prizes beside it. They come one after the other. */
    along: [0.2, 0.85] as Span,
    /** Odds that a prize has a guard, at tier 0 and tier 1. */
    guarded: [0.4, 1] as Span,
    /** A guard stands this far from its prize, surface to pickup, cu. */
    guardGap: [22, 50] as Span,
    guardRadius: [16, 30] as Span,
  },
};

const isWithin = (value: number, [lo, hi]: Span): boolean => value >= lo && value <= hi;

export const FIELD = TUNING.field;
export const STAGES = TUNING.stages;
export const CROSSING = TUNING.crossing;

/** Half width of a gap, cu. */
export const gapRadius = (tier: number, balance: BalanceConfig): number =>
  (balance.cruise.dodgeDistance * lerp(...TUNING.gap.dodges, tier)) / 2;

export interface LegPlan {
  /** Difficulty of the systems the leg leads to. */
  tier: number;
  region: RegionId;
  /** Rapidity a par run has on this leg. Sets how strong dust and drag are and when rocks cross. */
  parW: number;
  /** Forward extent, cu. */
  length: number;
  /** Directions in which ships leave the system toward each destination, rad. */
  bearings: readonly number[];
  /** Whether this is the first leg of a run. */
  isFirst: boolean;
}

/** What waits in each kind of place. */
const PRIZES: Record<LandmarkKind, Array<CruisePickup['kind']>> = {
  nebula: ['fuel', 'scrap'],
  asteroids: ['fuel', 'scrap', 'scrap'],
  rogue: ['fuel', 'scrap'],
  wreck: ['boost', 'scrap', 'scrap'],
  pulsar: ['fuel', 'scrap'],
};

/**
 * Lays out one course, or returns null when some required piece did not fit. A `relaxed` course leaves
 * those pieces out instead, so it always succeeds.
 */
export function buildCourse(
  rng: Rng,
  destinations: readonly LegDestination[],
  plan: LegPlan,
  balance: BalanceConfig,
  relaxed: boolean,
): Course | null {
  return new Builder(rng, destinations, plan, balance, relaxed).build();
}

class Builder {
  private readonly course: Course;
  private readonly length: number;
  /** Of a par ship, cu/s. */
  private readonly speed: number;
  /** How often a ship flying straight on may be hit. */
  private readonly mostHits: number;
  private readonly wantedHazards: number;
  private movers: number;
  private blooms = 0;
  /** From here on nothing may be added that makes the first leg too hard again. */
  private isEased = false;
  /** Finds that clouds keep away from. */
  private readonly treasures: Array<{ p: Vec3; room: number }> = [];
  private readonly kinds: LandmarkKind[] = [];
  /** Ways of a ship that never steers: one where it leaves for each destination, then one straight to each. */
  private readonly noses: Vec3[];
  private readonly straights: Vec3[];

  constructor(
    private readonly rng: Rng,
    private readonly destinations: readonly LegDestination[],
    private readonly plan: LegPlan,
    private readonly balance: BalanceConfig,
    private readonly relaxed: boolean,
  ) {
    this.course = new Course(balance, plan.parW);
    this.length = plan.length;
    this.speed = speedAt(plan.parW, balance);
    this.mostHits = plan.isFirst ? TUNING.straight.most.first : TUNING.straight.most.later;
    this.noses = plan.bearings.map((b) => ({ x: sin(b), y: 0, z: cos(b) }));
    this.straights = destinations.map(({ x, y }) => unit({ x, y, z: plan.length }));
    const { density, jitter } = TUNING.hazards;
    const base = (lerp(...density, plan.tier) * plan.length) / 1000;
    this.wantedHazards = Math.round(base) + rng.int(-jitter, jitter);
    this.movers = Math.round(this.wantedHazards * lerp(...TUNING.drift.share, plan.tier));
  }

  build(): Course | null {
    const { course, plan, relaxed } = this;
    if (!this.choosePlaces()) return null;
    // All gaps are known before the first rock is placed, so no place can close the gap of another.
    for (const place of course.landmarks) this.markGap(place);
    this.placeOpenings();
    for (const place of course.landmarks) if (!this.placeCore(place) && !relaxed) return null;
    for (const place of course.landmarks) if (!this.placeCrossers(place) && !relaxed) return null;
    if (!this.placeFlybys() && !relaxed) return null;
    if (!this.placeTreasure('exotic') && !relaxed) return null;
    // A leg where the pod does not fit goes without, like the half that never gets one.
    if (this.rng.chance(TUNING.snackOdds)) this.placeTreasure('snacks');
    for (const place of course.landmarks) this.blockRoutes(place);
    for (const place of course.landmarks) this.placePrizes(place);
    for (const place of course.landmarks) if (place.kind === 'asteroids') this.seedField(place);
    this.placeChain();
    if (plan.isFirst && !this.easeStart()) return null;
    this.fillQuiet();
    this.fillPlaces();
    this.blockNoses();
    return course;
  }

  private attempt(place: () => boolean): boolean {
    for (let i = 0; i < TUNING.tries; i++) if (place()) return true;
    return false;
  }

  private span([lo, hi]: Span): number {
    return this.rng.range(lo, hi);
  }

  private count([lo, hi]: Span): number {
    return this.rng.int(lo, hi);
  }

  private onRoute(d: LegDestination, f: number): Vec3 {
    return { x: d.x * f, y: d.y * f, z: this.length * f };
  }

  /** Two places on every direct route, shared where routes are close, and more out in the open. */
  private choosePlaces(): boolean {
    const { course } = this;
    let isDone = false;
    // Some first gaps leave no room for a second one out of line with them.
    for (let i = 0; i < TUNING.rounds && !isDone; i++) {
      course.landmarks.length = 0;
      isDone = TUNING.stages.every((stage) => this.placeStageAnew(stage));
    }
    if (!isDone && !this.relaxed) return false;
    for (let i = this.count(TUNING.detours); i > 0; i--) {
      if (course.landmarks.length >= TUNING.maxPlaces) break;
      const kind = this.nextKind();
      this.attempt(() => this.tryDetour(kind));
    }
    return true;
  }

  /** The first place can take the room the last one needs, so a stage may have to start over. */
  private placeStageAnew(stage: Span): boolean {
    const { rng, course, destinations } = this;
    const before = course.landmarks.length;
    for (let i = 0; i < TUNING.restarts; i++) {
      course.landmarks.length = before;
      if (this.placeStage(stage, rng.shuffle(destinations.map((_, k) => k)))) return true;
    }
    return false;
  }

  /** One stage of places, so that each route crosses exactly one of them. */
  private placeStage(stage: Span, order: readonly number[]): boolean {
    const covered = new Set<number>();
    for (const route of order) {
      if (covered.has(route)) continue;
      const kind = this.nextKind();
      if (!this.attempt(() => this.tryOnRoute(kind, stage, route, covered))) return false;
      for (const i of this.course.landmarks.at(-1)!.routes) covered.add(i);
    }
    return true;
  }

  /** All different until every kind of the region has had its turn. */
  private nextKind(): LandmarkKind {
    const odds = REGION_COURSE[this.plan.region].landmarks;
    const { kinds } = this;
    if (kinds.length === 0) {
      const left = Object.keys(odds) as LandmarkKind[];
      while (left.length > 0) {
        const [kind] = left.splice(this.rng.weighted(left.map((k) => odds[k]!)), 1);
        kinds.push(kind!);
      }
    }
    return kinds.shift()!;
  }

  /** The direct routes that lead through a place. */
  private crossedBy(centre: Vec3, radius: number): number[] {
    const f = centre.z / this.length;
    return this.destinations.flatMap((d, i) =>
      distance(this.onRoute(d, f), centre) < radius * TUNING.crossing ? [i] : [],
    );
  }

  private tryOnRoute(
    kind: LandmarkKind,
    stage: Span,
    route: number,
    covered: ReadonlySet<number>,
  ): boolean {
    const { rng, destinations } = this;
    const radius = this.span(TUNING.radius[kind]);
    const f = this.span(stage);
    let p = this.onRoute(destinations[route]!, f);
    if (destinations.length > 1 && rng.chance(TUNING.between)) {
      p = mix(p, this.onRoute(rng.pick([...destinations]), f), 0.5);
    }
    const centre = offset(p, radius * rng.range(0, TUNING.onRouteOffset), rng.range(0, TAU));
    const routes = this.crossedBy(centre, radius);
    if (!routes.includes(route) || routes.some((i) => covered.has(i))) return false;
    return this.tryPlace(kind, centre, radius, routes);
  }

  private tryDetour(kind: LandmarkKind): boolean {
    const { rng, destinations } = this;
    const radius = this.span(TUNING.radius[kind]);
    const { at, away, maxHeight, maxSlope } = TUNING.detour;
    const f = this.span(at);
    const from = this.onRoute(rng.pick([...destinations]), f);
    const centre = offset(from, this.span(away), rng.range(0, TAU));
    if (Math.abs(centre.y) > maxHeight) return false;
    if (distance(centre, { x: 0, y: 0, z: centre.z }) > centre.z * maxSlope) return false;
    const nearest = Math.min(...destinations.map((d) => distance(centre, this.onRoute(d, f))));
    if (nearest < away[0]) return false;
    const canReturn = destinations.some((d) => {
      const ring = { x: d.rings[0]!, y: d.rings[1]!, z: centre.z };
      return distance(ring, centre) < (d.rings[2]! - centre.z) * maxSlope;
    });
    return canReturn && this.tryPlace(kind, centre, radius, []);
  }

  private tryPlace(kind: LandmarkKind, centre: Vec3, radius: number, routes: number[]): boolean {
    const { rng, course, length, destinations } = this;
    const depth = length * this.span(TUNING.depth);
    const [near, far] = TUNING.field;
    if (centre.z - depth < near * length || centre.z + depth > far * length) return false;
    const isFree = course.landmarks.every((other) => {
      const dx = centre.x - other.centre.x;
      const dy = centre.y - other.centre.y;
      const across = Math.sqrt(dx * dx + dy * dy) - radius - other.radius;
      const along = Math.abs(centre.z - other.centre.z) - depth - other.depth;
      return Math.max(across, along) >= TUNING.placeRoom;
    });
    if (!isFree) return false;

    const width = gapRadius(this.plan.tier, this.balance);
    const { off, lead, tilt } = TUNING.gap;
    const side = rng.range(0, TAU);
    // Bodies fill the middle of their place, so the gap leads past them.
    const isBody = kind === 'rogue' || kind === 'pulsar';
    const reach = isBody
      ? width +
        this.span(TUNING.body.radius[kind === 'pulsar' ? 'neutronStar' : 'planet']) +
        this.span(TUNING.body.besideGap)
      : radius * rng.range(off[0], lerp(off[0], off[1], this.plan.tier));
    const middle = offset(centre, reach, side);
    for (const i of routes) {
      const line = this.onRoute(destinations[i]!, centre.z / length);
      if (distance(middle, line) < width + TUNING.gap.offRoute) return false;
    }
    // In from the start of the leg, out toward the system this place is on the way to.
    const target =
      routes.length > 0 ? destinations[rng.pick(routes)]! : this.nearestDestination(centre);
    const sx = lerp(
      middle.x / middle.z,
      (target.rings[0]! - middle.x) / (target.rings[2]! - middle.z),
      0.5,
    );
    const sy = lerp(
      middle.y / middle.z,
      (target.rings[1]! - middle.y) / (target.rings[2]! - middle.z),
      0.5,
    );
    // Tilting along the side it lies on keeps the gap of a body from running into it.
    const lean = rng.range(-tilt, tilt);
    const [tx, ty] = isBody
      ? [-sin(side) * lean, cos(side) * lean]
      : [lean, rng.range(-tilt, tilt)];
    const half = depth + lead;
    const end = (sign: number): Vec3 => ({
      x: middle.x + sign * half * (isBody ? tx : sx + tx),
      y: middle.y + sign * half * (isBody ? ty : sy + ty),
      z: middle.z + sign * half,
    });
    const gap = { a: end(-1), b: end(1), radius: width };
    if (!routes.every((i) => this.isOutOfLine(gap, i))) return false;
    course.landmarks.push({ kind, centre, radius, depth, gap, routes });
    return true;
  }

  /** Whether a route's second gap takes a turn after its first, and leaves time for it. */
  private isOutOfLine(gap: Gap, route: number): boolean {
    const first = this.course.landmarks.find((l) => l.routes.includes(route))?.gap;
    if (!first) return true;
    const { step, apart } = TUNING.gap;
    const { dodgeDistance } = this.balance.cruise;
    const seconds = (gap.a.z - first.b.z) / pacedSpeedAt(this.plan.parW, this.balance);
    const sideways = this.offRoute(gap, route);
    const before = this.offRoute(first, route);
    const steps = hypot(sideways.x - before.x, sideways.y - before.y) / dodgeDistance;
    return isWithin(seconds, apart) && isWithin(steps, step);
  }

  /** How far the middle of a gap lies off a direct route. */
  private offRoute({ a, b }: Gap, route: number): Vec3 {
    const middle = mix(a, b, 0.5);
    return minus(middle, this.onRoute(this.destinations[route]!, middle.z / this.length));
  }

  private nearestDestination(p: Vec3): LegDestination {
    const gap = (d: LegDestination) => distance(p, this.onRoute(d, p.z / this.length));
    return this.destinations.reduce((a, b) => (gap(b) < gap(a) ? b : a));
  }

  /** Wisps down the middle: the way through is where the lights are. */
  private markGap({ gap }: Landmark): void {
    const { wisps, marked } = TUNING.gap;
    const count = this.count(wisps);
    for (let i = 0; i < count; i++) {
      const p = mix(gap.a, gap.b, 0.5 + (i / (count - 1) - 0.5) * marked);
      this.course.tryPickup('fuel', this.balance.cruise.padWispFuel, p);
    }
  }

  /** A point inside the place, evenly spread over its volume. */
  private inside({ centre, radius, depth }: Landmark, reach = 1): Vec3 {
    const { rng } = this;
    for (;;) {
      const x = rng.range(-1, 1);
      const y = rng.range(-1, 1);
      const z = rng.range(-1, 1);
      if (x * x + y * y + z * z > 1) continue;
      const k = radius * reach;
      return { x: centre.x + x * k, y: centre.y + y * k, z: centre.z + z * depth * reach };
    }
  }

  private rock(p: Vec3, radius: number): CruiseHazard {
    return { kind: 'debris', ...p, radius, damage: TUNING.rock.damage };
  }

  /** Places a rock, unless a ship flying straight on would then be hit too often. */
  private tryObstacle(rock: CruiseHazard, drift?: Vec3, crossing?: Gap): boolean {
    const { course } = this;
    if (!course.tryHazard(rock, drift, crossing)) return false;
    const placed = course.hazards.at(-1)!;
    const isTooMuch =
      (this.isEased && this.excess() !== null) ||
      [...this.noses, ...this.straights].some(
        (way) => hitTime(placed, way, this.speed) !== null && this.hitsOn(way) > this.mostHits,
      );
    if (isTooMuch) course.dropAfter(course.hazards.length - 1);
    return !isTooMuch;
  }

  /** How often a ship is hit that flies straight along `way`. For a moment after each hit nothing can hurt it. */
  private hitsOn(way: Vec3): number {
    const times = this.course.hazards.map((h) => hitTime(h, way, this.speed));
    return this.countHits(times, this.balance.cruise.invulnSeconds);
  }

  private countHits(times: ReadonlyArray<number | null>, safeSeconds: number): number {
    let hits = 0;
    let safeUntil = 0;
    for (const t of times.filter((t) => t !== null).sort((a, b) => a - b)) {
      if (t < safeUntil) continue;
      hits += 1;
      safeUntil = t + safeSeconds;
    }
    return hits;
  }

  /** Takes away rocks and clouds until the first leg is not too hard. False if a body is what makes it so. */
  private easeStart(): boolean {
    const { hazards } = this.course;
    for (let i = this.excess(); i !== null; i = this.excess()) {
      // The place of a body needs it. Only a relaxed leg gives it up.
      if (hazards[i]!.kind === 'rogue' && !this.relaxed) return false;
      this.course.drop(i);
    }
    this.isEased = true;
    return true;
  }

  /**
   * On the first leg of a run no ship that flies straight on, slow or fast, may meet more than it can take. This is
   * a hazard too many, or null. A body in such a way always is: the bounce would send the ship who knows where.
   */
  private excess(): number | null {
    const { hazards } = this.course;
    const safe = this.balance.cruise.invulnSeconds * TUNING.straight.safeShare;
    const ways = this.firstWays();
    const body = hazards.findIndex((h, i) => h.kind === 'rogue' && ways.some((w) => w[i] !== null));
    if (body >= 0) return body;
    const isCloud = (i: number) => hazards[i]!.kind === 'dust';
    const tooHard = ways.find((times) => {
      // Being safe after a hit does not stop heat, so every cloud counts.
      const clouds = times.filter((t, i) => t !== null && isCloud(i)).length;
      const rocks = times.filter((_, i) => !isCloud(i));
      return clouds + this.countHits(rocks, safe) > this.mostHits;
    });
    return tooHard ? tooHard.findLastIndex((t) => t !== null) : null;
  }

  /** For every straight way through the leg at every pace: when the ship meets each hazard, or null. */
  private firstWays(): Array<Array<number | null>> {
    const { paces, margin } = TUNING.straight;
    // A pilot who ignores the rocks heads for the first ring, which is not quite the way to the destination.
    const toRings = this.destinations.map(({ rings: [x, y, z] }) => unit({ x: x!, y: y!, z: z! }));
    return [...this.noses, ...this.straights, ...toRings].flatMap((way) =>
      paces.map((pace) => {
        const speed = speedAt(this.plan.parW * pace, this.balance);
        return this.course.hazards.map((h) =>
          h.kind === 'dust' ? crossTime(h, way, speed) : hitTime(h, way, speed, margin),
        );
      }),
    );
  }

  /** A ship that leaves the system and never steers meets a rock too. */
  private blockNoses(): void {
    const { rng, course, length } = this;
    const { at, off, radius: size } = TUNING.straight;
    for (const way of this.noses) {
      const isBlocked = course.hazards.some(
        (h) => !isDrifting(h) && hitTime(h, way, this.speed) !== null,
      );
      if (isBlocked) continue;
      this.attempt(() => {
        const z = length * this.span(at);
        const line = { x: (way.x / way.z) * z, y: 0, z };
        const radius = this.span(size);
        const p = offset(line, radius * off * rng.range(0, 1), rng.range(0, TAU));
        return this.tryObstacle(this.rock(p, radius));
      });
    }
  }

  /** Places a rock, drifting as long as the leg still wants movers, or always if it `mustDrift`. */
  private tryRock(p: Vec3, radius: number, mustDrift = false): boolean {
    const { rng, course, plan } = this;
    // Movers are mixed in at the rate still needed, so that they turn up in every place.
    const left = Math.max(1, this.wantedHazards - course.hazards.length);
    if (!mustDrift && !rng.chance(Math.min(1, this.movers / left))) {
      return this.tryObstacle(this.rock(p, radius));
    }
    const speed = this.span(TUNING.drift.speed) * (1 + TUNING.drift.tierBoost * plan.tier);
    const angle = rng.range(0, TAU);
    const along = speed * TUNING.drift.along * rng.range(-1, 1);
    const drift = { x: speed * cos(angle), y: speed * sin(angle), z: along };
    if (!this.tryObstacle(this.rock(p, radius), drift)) return false;
    this.movers -= 1;
    return true;
  }

  private tryCloud(p: Vec3): boolean {
    const cloud = this.cloud(p);
    const isFree = this.treasures.every((t) => distance(t.p, p) > cloud.radius + t.room);
    if (!isFree || !this.course.tryHazard(cloud)) return false;
    if (!this.isEased || this.excess() === null) return true;
    this.course.drop(this.course.hazards.length - 1);
    return false;
  }

  private cloud(p: Vec3): CruiseHazard {
    const { radius: size, heat, dragDw } = TUNING.cloud;
    const { parW, region } = this.plan;
    const radius = this.span(size);
    const crossing = (2 * radius) / speedAt(parW, this.balance);
    if (this.rng.chance(REGION_COURSE[region].darkShare)) {
      return { kind: 'darkCloud', ...p, radius, dragK: this.span(dragDw) / crossing };
    }
    const heatRate = this.span(heat) / Math.sqrt(cosh(parW)) / crossing;
    return { kind: 'dust', ...p, radius, heatRate };
  }

  /** The body in the middle of a rogue or pulsar place. */
  private placeCore(place: Landmark): boolean {
    if (place.kind !== 'rogue' && place.kind !== 'pulsar') return true;
    const { centre, gap } = place;
    const { ring, dw, damage, besideGap } = TUNING.body;
    const room = distanceToSegment(gap.a, gap.b, centre) - gap.radius - besideGap[0] / 2;
    let body: RogueBody = 'neutronStar';
    if (place.kind === 'rogue')
      body = this.rng.chance(TUNING.body.planetShare) ? 'planet' : 'brownDwarf';
    const radius = Math.min(room, TUNING.body.radius[body][1]);
    const hazard: CruiseHazard = {
      kind: 'rogue',
      body,
      ...centre,
      radius,
      damage: damage[body],
      flybyRadius: radius + this.span(ring),
      flybyDw: this.span(dw[body]),
    };
    return this.course.tryHazard(hazard);
  }

  /** Rocks that cross the gap just when a par ship comes along. */
  private placeCrossers({ gap }: Landmark): boolean {
    const { rng, plan, balance } = this;
    const { count, radius: size, speed, tierBoost, along, off } = TUNING.crossers;
    const wanted = Math.round(lerp(...count, plan.tier));
    for (let i = 0; i < wanted; i++) {
      const isPlaced = this.attempt(() => {
        const f = lerp(...along, (i + rng.range(0, 1)) / wanted);
        const p = offset(
          mix(gap.a, gap.b, f),
          gap.radius * off * rng.range(0, 1),
          rng.range(0, TAU),
        );
        const v = this.span(speed) * (1 + tierBoost * plan.tier);
        const angle = rng.range(0, TAU);
        const drift = { x: v * cos(angle), y: v * sin(angle), z: 0 };
        const radius = this.span(size);
        if (!this.isClearOfBodies(p, drift, radius)) return false;
        // Rocks are placed where they are when a ship comes straight ahead. The way through the gap is longer.
        const late = laneTime(gap, p, plan.parW, balance) - meetTime(p.z, plan.parW, balance);
        const early = offset(p, -v * late, angle);
        return this.tryObstacle(this.rock(early, radius), drift, gap);
      });
      if (isPlaced) this.movers -= 1;
      else if (!this.relaxed) return false;
    }
    return true;
  }

  private isClearOfBodies(p: Vec3, drift: Vec3, radius: number): boolean {
    const { near, bodyRoom } = TUNING.crossers;
    const at = (t: number): Vec3 => ({ x: p.x + drift.x * t, y: p.y + drift.y * t, z: p.z });
    return this.course.hazards.every(
      (h) =>
        h.kind !== 'rogue' ||
        distanceToSegment(at(-near), at(near), h) > h.radius + radius + bodyRoom,
    );
  }

  /** Whoever flies straight at the target instead of looking for the gap meets these. */
  private blockRoutes(place: Landmark): void {
    const { rng, destinations, length, plan } = this;
    const { count, off, radius } = TUNING.blockers;
    for (const route of place.routes) {
      for (let i = Math.round(lerp(...count, plan.tier)); i > 0; i--) {
        if (this.hitsOn(this.straights[route]!) >= this.mostHits) break;
        this.attempt(() => {
          const z = place.centre.z + place.depth * rng.range(-0.9, 0.9);
          const line = this.onRoute(destinations[route]!, z / length);
          const p = offset(line, rng.range(0, off), rng.range(0, TAU));
          // One cloud alone does no harm, so the first is always a rock.
          if (i > 1 && place.kind === 'nebula' && rng.chance(TUNING.cloud.share)) {
            return this.tryCloud(p);
          }
          return this.tryRock(p, this.span(radius));
        });
      }
    }
  }

  /** Crossing rocks would use up what a calm leg has left, so its rock fields are brought up to the least first. */
  private seedField(place: Landmark): void {
    const least = Math.round(lerp(...TUNING.hazards.fieldRocks, this.plan.tier));
    for (let i = least - this.course.rocksIn(place); i > 0; i--) {
      this.attempt(() => this.tryRock(this.inside(place), this.span(TUNING.rock.radius.asteroids)));
    }
  }

  /** Lights within the first seconds of every route, in line with the gap ahead. */
  private placeOpenings(): void {
    const { course, destinations, length, balance } = this;
    destinations.forEach((d, i) => {
      const first = course.landmarks.find((l) => l.routes.includes(i));
      const to = first ? first.gap.a : this.onRoute(d, TUNING.field[0]);
      for (const f of TUNING.opening.at) {
        const p = mix({ x: 0, y: 0, z: 0 }, to, (f * length) / to.z);
        course.tryPickup('fuel', balance.cruise.padWispFuel, p);
      }
    });
  }

  /** Every route gets a body to swing by, and a lone route gets two. */
  private placeFlybys(): boolean {
    const { rng, course, destinations } = this;
    const { least, at, radius: size, ring, dw, besideRoute } = TUNING.flyby;
    const order = rng.shuffle([...destinations]);
    for (let i = 0; i < Math.max(least, order.length); i++) {
      const isPlaced = this.attempt(() => {
        const slot = at[Math.floor(i / order.length)]!;
        const radius = this.span(size);
        const flybyRadius = radius + this.span(ring);
        const from = this.onRoute(order[i % order.length]!, this.span(slot));
        const p = offset(from, flybyRadius + this.span(besideRoute), rng.range(0, TAU));
        return course.tryHazard({
          kind: 'rogue',
          body: 'planet',
          ...p,
          radius,
          damage: TUNING.body.damage.planet,
          flybyRadius,
          flybyDw: this.span(dw),
        });
      });
      if (!isPlaced && !this.relaxed) return false;
    }
    return true;
  }

  /** Whether a ship on one of `routes` can turn toward `p` and still make its rings. */
  private isWithinReach(p: Vec3, routes: readonly number[]): boolean {
    const [there, back] = TUNING.treasure.maxSlope;
    if (distance(p, { x: 0, y: 0, z: p.z }) > p.z * there) return false;
    return routes.some((i) => {
      const [x, y, z] = this.destinations[i]!.rings as [number, number, number];
      return distance(p, { x, y, z: p.z }) < (z - p.z) * back;
    });
  }

  /** Puts a great find into a field, off its gap and among drifting rocks. */
  private placeTreasure(kind: 'exotic' | 'snacks'): boolean {
    const { rng, course } = this;
    const { amount, outsideGap, guards, guardGap, guardRadius, cloudRoom, tries } = TUNING.treasure;
    const wanted = Math.round(lerp(...guards, this.plan.tier));
    const onRoutes = course.landmarks.filter((l) => l.routes.length > 0);
    if (onRoutes.length === 0) return false;
    for (let i = 0; i < tries; i++) {
      const place = rng.pick(onRoutes);
      const { gap, routes } = place;
      const middle = mix(gap.a, gap.b, this.span(TUNING.prizes.along));
      const p = offset(middle, gap.radius + this.span(outsideGap), rng.range(0, TAU));
      if (!isInside(place, p) || !this.isWithinReach(p, routes)) continue;
      if (!course.tryPickup(kind, amount, p)) continue;
      const before = course.hazards.length;
      const { movers } = this;
      let placed = 0;
      for (let k = 0; k < wanted; k++) {
        const isPlaced = this.attempt(() => {
          const radius = this.span(guardRadius);
          const reach = radius + this.span(guardGap);
          const back = reach * rng.range(0, 0.9);
          const side = Math.sqrt(reach * reach - back * back);
          return this.tryRock(offset(p, side, rng.range(0, TAU), -back), radius, true);
        });
        if (isPlaced) placed += 1;
      }
      if (placed === wanted) {
        this.treasures.push({ p, room: cloudRoom });
        return true;
      }
      course.dropAfter(before);
      course.dropLastPickup();
      this.movers = movers;
    }
    return false;
  }

  /** Puts something to do into every stretch of a direct route that has nothing for too long. */
  private fillQuiet(): void {
    const { rng, course, destinations, plan, balance, length } = this;
    const { off, pads, padStep, rockOff, rockRadius, rounds, padEvery } = TUNING.filler;
    let turn = 0;
    for (const d of destinations) {
      for (let i = 0; i < rounds; i++) {
        const quiet = longestQuiet(d, course, plan.parW, length, balance);
        if (quiet.seconds <= MAX_QUIET) break;
        // Not always the exact middle, or a stretch where nothing fits would never get anything.
        const z = lerp(quiet.from, quiet.to, rng.range(0.35, 0.65));
        const line = this.onRoute(d, z / length);
        const angle = rng.range(0, TAU);
        turn += 1;
        if (turn % padEvery !== 0) {
          const radius = this.span(rockRadius);
          this.tryRock(offset(line, radius + this.span(rockOff), angle), radius);
        } else {
          const reach = this.span(off);
          for (let k = 0; k < pads; k++) {
            const p = offset(line, reach, angle, (k - (pads - 1) / 2) * padStep);
            course.tryPickup('fuel', balance.cruise.padWispFuel, p);
          }
        }
      }
    }
  }

  /** Prizes sit off the gap, each with a guard: a rock beside it, or the heart of a cloud. */
  private placePrizes(place: Landmark): void {
    const { course, balance, rng } = this;
    const { outsideGap, guardGap, guardRadius } = TUNING.prizes;
    const { gap } = place;
    const kinds = rng.shuffle([...PRIZES[place.kind]]);
    const [first, last] = TUNING.prizes.along;
    for (const [i, kind] of kinds.entries()) {
      if (kind === 'fuel' && ++this.blooms > TUNING.prizes.maxBlooms) continue;
      const amount =
        kind === 'fuel' ? balance.cruise.padBloomFuel : TUNING.prizes[kind as 'boost' | 'scrap'];
      let at: Vec3 | null = null;
      const placed = this.attempt(() => {
        const f = lerp(first, last, (i + rng.range(0, 1)) / kinds.length);
        const reach = gap.radius + this.span(outsideGap);
        const p = offset(mix(gap.a, gap.b, f), reach, rng.range(0, TAU));
        if (!course.tryPickup(kind, amount, p)) return false;
        at = p;
        return true;
      });
      if (!placed || at === null) continue;
      if (!rng.chance(lerp(...TUNING.prizes.guarded, this.plan.tier))) continue;
      const prize: Vec3 = at;
      this.attempt(() => {
        if (place.kind === 'nebula')
          return this.tryCloud(offset(prize, rng.range(0, 40), rng.range(0, TAU)));
        const radius = this.span(guardRadius);
        const reach = radius + this.span(guardGap);
        // Beside the prize or in front of it, never behind it where nobody would notice.
        const back = reach * rng.range(0, 0.9);
        const side = Math.sqrt(reach * reach - back * back);
        return this.tryRock(offset(prize, side, rng.range(0, TAU), -back), radius);
      });
    }
  }

  private placeChain(): void {
    const { course, plan, rng, balance } = this;
    const { fromTier, pieces, radius, step, bend } = TUNING.chain;
    const places = course.landmarks.filter((l) => l.kind === 'asteroids' || l.kind === 'wreck');
    if (plan.tier < fromTier || places.length === 0) return;
    this.attempt(() => {
      let p = this.inside(places[0]!, 0.8);
      let angle = rng.range(0, TAU);
      const before = course.hazards.length;
      for (let i = this.count(pieces); i > 0; i--) {
        if (!course.tryHazard(this.rock(p, this.span(radius)))) {
          course.dropAfter(before);
          return false;
        }
        p = offset(p, balance.cruise.dodgeDistance, angle, this.span(step));
        angle += rng.range(-bend, bend);
      }
      return true;
    });
  }

  /** Fills the places up to the leg's hazard count, and scatters the rest in between. */
  private fillPlaces(): void {
    const { rng, course, wantedHazards } = this;
    const { share, loose } = TUNING.hazards;
    const weights = course.landmarks.map((l) => share[l.kind]);
    const sum = weights.reduce((a, b) => a + b, 0);
    const odds = [...weights, sum > 0 ? (loose * sum) / (1 - loose) : 1];
    // Bounded, because a small place can be full before the count is reached.
    for (let i = 0; i < wantedHazards * 4 && course.hazards.length < wantedHazards; i++) {
      const place = course.landmarks[rng.weighted(odds)];
      this.attempt(() => {
        if (!place) {
          const p = this.onRoute(rng.pick(this.destinations), this.span(TUNING.field));
          const at = offset(p, rng.range(0, TUNING.hazards.looseReach), rng.range(0, TAU));
          return this.tryRock(at, this.span(TUNING.rock.looseRadius));
        }
        const p = this.inside(place);
        if (place.kind === 'nebula' && rng.chance(TUNING.cloud.share)) {
          return this.tryCloud(p);
        }
        return this.tryRock(p, this.span(TUNING.rock.radius[place.kind]));
      });
    }
  }
}
