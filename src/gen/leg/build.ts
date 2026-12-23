import type { BalanceConfig } from '@/contracts/balance';
import type { Rng } from '@/contracts/core-api';
import type { CruiseHazard, CruisePickup, LegDestination } from '@/contracts/cruise';
import type { RegionId } from '@/contracts/galaxy';
import type { Vec3 } from '@/contracts/math';
import { clamp, cos, cosh, lerp, sin, TAU } from '@/core/dmath';
import { Course, type Landmark, type LandmarkKind } from './course';
import { speedAt } from './drift';
import { distance, distanceToSegment, mix, offset } from './lines';
import { REGION_COURSE, type RogueBody } from './tables';

type Span = readonly [number, number];

const TUNING = {
  tries: 150,
  /** Places as fractions of the leg, and how many of them. */
  field: [0.16, 0.7] as Span,
  places: [3, 5] as Span,
  /** Extra places beyond one per destination, which become detours. */
  detours: [1, 2] as Span,

  /** Half width and half length of each kind of place, cu. */
  size: {
    nebula: { radius: [280, 400], depth: [300, 430] },
    asteroids: { radius: [280, 420], depth: [330, 480] },
    rogue: { radius: [280, 360], depth: [220, 320] },
    wreck: { radius: [190, 260], depth: [180, 260] },
    pulsar: { radius: [260, 340], depth: [220, 300] },
  } as Record<LandmarkKind, { radius: Span; depth: Span }>,

  /** A direct route meets its place between these planes. */
  onRoute: [0.26, 0.62] as Span,
  /** How far the middle of a place lies off the direct route, as a share of its radius. */
  onRouteOffset: 0.45,
  /** Rocks or clouds right on a direct route in each of its places, at tier 0 and tier 1. */
  blockers: {
    count: [1, 4] as Span,
    /** How far they lie off the route at most, cu. */
    off: 30,
    radius: [22, 46] as Span,
  },
  detour: {
    at: [0.24, 0.58] as Span,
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
    /** Width in dodge distances at tier 1 and tier 0. The promise is at least 2.5. */
    dodges: [2.6, 3.6] as Span,
    /** Gap off the middle of the place, as a share of its radius: least and most at tier 1. */
    off: [0.3, 0.6] as Span,
    /** Free space between the gap and the direct route at the middle of the place, cu. */
    offRoute: 25,
    /** Tilt of the gap against the straight way, rad. */
    tilt: 0.16,
    /** Gap beyond the place at both ends, cu. */
    lead: 60,
    wisps: [4, 6] as Span,
    wispGap: 120,
  },

  hazards: {
    count: [20, 45] as Span,
    jitter: 2,
    /** Share of rocks scattered between the places. */
    loose: 0.16,
    looseReach: 900,
    /** How many hazards each kind of place asks for, relative to the others. */
    share: { nebula: 1.6, asteroids: 4, rogue: 2, wreck: 2, pulsar: 2 } as Record<
      LandmarkKind,
      number
    >,
  },
  drift: {
    fromTier: 0.3,
    /** Share of all hazards that move. */
    share: 0.36,
    speed: [8, 30] as Span,
    /** Motion along the leg, as a share of the motion across it. */
    along: 0.2,
  },

  rock: {
    radius: {
      nebula: [12, 26],
      asteroids: [14, 46],
      rogue: [16, 34],
      wreck: [14, 40],
      pulsar: [12, 28],
    } as Record<LandmarkKind, Span>,
    looseRadius: [12, 34] as Span,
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
  /** Rocks in a row, each one dodge from the last: smashing one sets up the next. */
  chain: {
    fromTier: 0.3,
    pieces: [3, 4] as Span,
    radius: [10, 15] as Span,
    step: [85, 110] as Span,
    bend: 0.6,
  },

  prizes: {
    snacks: 1,
    boost: 1,
    scrap: 5,
    /** How far prizes lie beyond the edge of the gap, cu: out of the lane, in among the rocks, and back. */
    outsideGap: [35, 120] as Span,
    /** Part of the gap that has prizes beside it. They come one after the other. */
    along: [0.2, 0.85] as Span,
    /** A guard stands this far from its prize, surface to pickup, cu. */
    guardGap: [22, 50] as Span,
    guardRadius: [16, 30] as Span,
  },
};

export const FIELD = TUNING.field;
export const HAZARD_COUNT = TUNING.hazards.count;
export const movesFrom = TUNING.drift.fromTier;

/** Half width of a gap, cu. */
export const gapRadius = (tier: number, balance: BalanceConfig): number =>
  (balance.cruise.dodgeDistance * lerp(TUNING.gap.dodges[1], TUNING.gap.dodges[0], tier)) / 2;

export interface LegPlan {
  /** Difficulty of the systems the leg leads to. */
  tier: number;
  region: RegionId;
  /** Rapidity a par run has on this leg. Sets how strong dust and drag are and when rocks cross. */
  parW: number;
}

/** What waits in each kind of place. */
const PRIZES: Record<LandmarkKind, Array<CruisePickup['kind']>> = {
  nebula: ['fuel', 'scrap'],
  asteroids: ['fuel', 'scrap', 'scrap'],
  rogue: ['fuel', 'scrap'],
  wreck: ['snacks', 'boost', 'scrap'],
  pulsar: ['fuel', 'snacks'],
};

/** Lays out one course, or returns null when some required piece did not fit. */
export function buildCourse(
  rng: Rng,
  destinations: readonly LegDestination[],
  plan: LegPlan,
  balance: BalanceConfig,
): Course | null {
  return new Builder(rng, destinations, plan, balance).build();
}

class Builder {
  private readonly course: Course;
  private readonly length: number;
  private readonly wantedHazards: number;
  private movers: number;

  constructor(
    private readonly rng: Rng,
    private readonly destinations: readonly LegDestination[],
    private readonly plan: LegPlan,
    private readonly balance: BalanceConfig,
  ) {
    this.course = new Course(balance, plan.parW);
    this.length = balance.cruise.legLengthCu;
    const { count, jitter } = TUNING.hazards;
    const base = Math.round(lerp(count[0], count[1], plan.tier)) + rng.int(-jitter, jitter);
    this.wantedHazards = clamp(base, count[0], count[1]);
    const { fromTier, share } = TUNING.drift;
    this.movers = plan.tier >= fromTier ? Math.round(this.wantedHazards * share) : 0;
  }

  build(): Course | null {
    const { course } = this;
    if (!this.choosePlaces()) return null;
    // All gaps are known before the first rock is placed, so no place can close the gap of another.
    for (const place of course.landmarks) this.markGap(place);
    for (const place of course.landmarks) if (!this.placeCore(place)) return null;
    for (const place of course.landmarks) this.blockRoute(place);
    for (const place of course.landmarks) this.placePrizes(place);
    this.placeChain();
    this.fillPlaces();
    return course.hazards.length >= TUNING.hazards.count[0] ? course : null;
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

  /** One place on every direct route, and more of them out in the open. */
  private choosePlaces(): boolean {
    const { rng, destinations, course } = this;
    const [least, most] = TUNING.places;
    const total = clamp(destinations.length + this.count(TUNING.detours), least, most);
    const onRoute = Math.min(total - 1, Math.max(destinations.length, 2));
    const kinds = this.drawKinds(total);
    const first = rng.int(0, destinations.length - 1);
    for (let i = 0; i < total; i++) {
      const route = i < onRoute ? (first + i) % destinations.length : -1;
      if (!this.attempt(() => this.tryPlace(kinds[i]!, route))) return false;
    }
    return course.landmarks.length === total;
  }

  /** All different as long as the region has enough kinds. */
  private drawKinds(total: number): LandmarkKind[] {
    const odds = REGION_COURSE[this.plan.region].landmarks;
    const drawn: LandmarkKind[] = [];
    while (drawn.length < total) {
      const all = Object.keys(odds) as LandmarkKind[];
      const fresh = all.filter((kind) => !drawn.includes(kind));
      const pool = fresh.length > 0 ? fresh : (['asteroids', 'nebula'] as const);
      drawn.push(pool[this.rng.weighted(pool.map((kind) => odds[kind]!))]!);
    }
    return drawn;
  }

  private tryPlace(kind: LandmarkKind, route: number): boolean {
    const { rng, course, length, destinations } = this;
    const radius = this.span(TUNING.size[kind].radius);
    const depth = this.span(TUNING.size[kind].depth);
    let centre: Vec3;
    if (route >= 0) {
      const p = this.onRoute(destinations[route]!, this.span(TUNING.onRoute));
      centre = offset(p, radius * rng.range(0, TUNING.onRouteOffset), rng.range(0, TAU));
    } else {
      const { at, away, maxHeight, maxSlope } = TUNING.detour;
      const f = this.span(at);
      const from = this.onRoute(rng.pick(destinations), f);
      centre = offset(from, this.span(away), rng.range(0, TAU));
      if (Math.abs(centre.y) > maxHeight) return false;
      if (distance(centre, { x: 0, y: 0, z: centre.z }) > centre.z * maxSlope) return false;
      const nearest = Math.min(...destinations.map((d) => distance(centre, this.onRoute(d, f))));
      if (nearest < away[0]) return false;
      const canReturn = destinations.some((d) => {
        const ring = { x: d.rings[0]!, y: d.rings[1]!, z: centre.z };
        return distance(ring, centre) < (d.rings[2]! - centre.z) * maxSlope;
      });
      if (!canReturn) return false;
    }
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
    if (route >= 0) {
      const line = this.onRoute(destinations[route]!, centre.z / length);
      if (distance(middle, line) < width + TUNING.gap.offRoute) return false;
    }
    // In from the start of the leg, out toward the system this place is on the way to.
    const target = route >= 0 ? destinations[route]! : this.nearestDestination(centre);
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
    course.landmarks.push({ kind, centre, radius, depth, gap, route });
    return true;
  }

  private nearestDestination(p: Vec3): LegDestination {
    const gap = (d: LegDestination) => distance(p, this.onRoute(d, p.z / this.length));
    return this.destinations.reduce((a, b) => (gap(b) < gap(a) ? b : a));
  }

  /** Wisps down the middle: the way through is where the lights are. */
  private markGap({ gap }: Landmark): void {
    const { wisps, wispGap } = TUNING.gap;
    const count = this.count(wisps);
    const run = distance(gap.a, gap.b);
    const share = Math.min(1, ((count - 1) * wispGap) / run);
    for (let i = 0; i < count; i++) {
      const p = mix(gap.a, gap.b, 0.5 + (i / (count - 1) - 0.5) * share);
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

  /** Places a rock, drifting as long as the leg still wants movers. */
  private tryRock(p: Vec3, radius: number): boolean {
    const { rng, course } = this;
    if (this.movers <= 0) return course.tryHazard(this.rock(p, radius));
    const speed = this.span(TUNING.drift.speed);
    const angle = rng.range(0, TAU);
    const along = speed * TUNING.drift.along * rng.range(-1, 1);
    const drift = { x: speed * cos(angle), y: speed * sin(angle), z: along };
    if (!course.tryHazard(this.rock(p, radius), drift)) return false;
    this.movers -= 1;
    return true;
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

  /** Whoever flies straight at the target instead of looking for the gap meets these. */
  private blockRoute(place: Landmark): void {
    const { rng, course, destinations, length, plan } = this;
    if (place.route < 0) return;
    const { count, off, radius } = TUNING.blockers;
    for (let i = Math.round(lerp(count[0], count[1], plan.tier)); i > 0; i--) {
      this.attempt(() => {
        const z = place.centre.z + place.depth * rng.range(-0.9, 0.9);
        const line = this.onRoute(destinations[place.route]!, z / length);
        const p = offset(line, rng.range(0, off), rng.range(0, TAU));
        if (place.kind === 'nebula' && rng.chance(TUNING.cloud.share)) {
          return course.tryHazard(this.cloud(p));
        }
        return this.tryRock(p, this.span(radius));
      });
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
      const amount =
        kind === 'fuel'
          ? balance.cruise.padBloomFuel
          : TUNING.prizes[kind as 'snacks' | 'boost' | 'scrap'];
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
      const prize: Vec3 = at;
      this.attempt(() => {
        if (place.kind === 'nebula')
          return course.tryHazard(this.cloud(offset(prize, rng.range(0, 40), rng.range(0, TAU))));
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
    const odds = [...weights, (loose * sum) / (1 - loose)];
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
          return course.tryHazard(this.cloud(p));
        }
        return this.tryRock(p, this.span(TUNING.rock.radius[place.kind]));
      });
    }
  }
}
