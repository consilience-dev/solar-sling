import type { BalanceConfig } from '@/contracts/balance';
import type { Rng } from '@/contracts/core-api';
import type { CruiseHazard } from '@/contracts/cruise';
import type { RegionId } from '@/contracts/galaxy';
import type { Vec3 } from '@/contracts/math';
import { C_CU } from '@/contracts/units';
import { clamp, cos, cosh, hypot, lerp, sin, tanh } from '@/core/dmath';
import type { Course } from './course';
import { type CourseLine, distance, pointOn } from './lines';
import { isCore, REGION_COURSE, type RogueBody } from './tables';

type Span = readonly [number, number];

const TUNING = {
  /** Mid-field as fractions of the leg (04-cruise-spec §5). */
  field: [0.17, 0.69] as Span,
  tries: 120,
  /** Steepest hop from one pickup to the next, so that a detour leads on, not astray. */
  maxHop: 0.22,

  /** Fuel on offer per leg, in fuel at the nominal pad amounts, so tuning the amounts keeps the layout. */
  fuel: { min: 64, max: 78, wisp: 2, bloom: 15 },
  wispGap: 120,

  trueChain: {
    /** Wisps on each true line; with many destinations the shorter chain keeps the total in budget. */
    pads: 5,
    padsCrowded: 4,
    crowdedFrom: 4,
    /** Earlier than this the true line is too close to the level line. */
    from: 0.46,
    to: 0.69,
    /** Free run between the last wisp and the dodge gate, cu. */
    beforeGate: 200,
  },
  /**
   * The good route of the leg: wisps lead off one true line to a bloom half-way to another, and from
   * there it is a gentle turn to the wisps of that other line.
   */
  route: {
    pads: [5, 7] as Span,
    bloomAt: [0.27, 0.46] as Span,
    /** Bloom between the two lines, as a share of the gap. */
    between: [0.42, 0.58] as Span,
    /** Bloom beside the line when there is only one, cu. */
    beside: [155, 210] as Span,
    /** Height added to a bloom between lines that are too close together, cu. */
    lift: [0, 170] as Span,
    /** Free run between the last wisp and the bloom, cu. */
    beforeBloom: [130, 220] as Span,
    /** The path starts this far off its line, cu. */
    offStart: 34,
  },
  link: {
    blooms: [2, 3] as Span,
    links: [1, 2] as Span,
    pads: [4, 7] as Span,
    /** Early on the leg, away from the wisps of the true lines, and next to a bloom... */
    field: [0.17, 0.5] as Span,
    /** ...unless that fails this many times. */
    fussyTries: 80,
    anywhere: [0.17, 0.66] as Span,
    /** Free space to other chains, cu. */
    chainRoom: 85,
    /** A link leaves one line and ends this share of the gap before the other. */
    share: [0.16, 0.84] as Span,
    /** Lines closer than this at the middle of the chain need no link, cu. */
    minGap: 150,
    /** Sideways reach of a chain that swings out and back when there is no second line, cu. */
    detour: [130, 220] as Span,
    /** Share of that reach at both ends of the swing. */
    detourEnds: 0.6,
    /** Steepest link: sideways distance over path length. */
    maxSlant: 0.6,
    /** Height of the bow a link may make, cu. */
    lift: 30,
  },

  gate: {
    at: [0.64, 0.68] as Span,
    radius: [12, 28] as Span,
    /** Other hazards keep this far away, so the dodge lands in the open, cu. */
    landing: 90,
    rewardSide: 62,
    rewardAfter: [40, 80] as Span,
  },

  rogue: {
    at: [0.24, 0.58] as Span,
    radius: {
      planet: [30, 70],
      brownDwarf: [60, 110],
      neutronStar: [30, 42],
    } as Record<RogueBody, Span>,
    damage: { planet: 1, brownDwarf: 1, neutronStar: 2 } as Record<RogueBody, number>,
    dw: {
      planet: [0.03, 0.08],
      brownDwarf: [0.03, 0.08],
      neutronStar: [0.06, 0.1],
    } as Record<RogueBody, Span>,
    /** All flybys of a leg together. */
    maxDw: 0.12,
    /** Width of the flyby ring outside the surface, cu. */
    ring: [40, 68] as Span,
    /** Distance of the centre from the nearest line, cu. */
    offLine: [80, 200] as Span,
    /** The ring stays this far from the line: diving in is a choice, cu. */
    choice: 8,
    /** A bloom sits in the flyby ring, this share of its width from the surface... */
    bloomInRing: [0.5, 0.8] as Span,
    /** ...and this far behind the body's plane, cu. */
    bloomAfter: [20, 70] as Span,
    bloomChance: 0.75,
  },

  bloom: {
    at: [0.2, 0.55] as Span,
    offLine: [152, 345] as Span,
    /** Most blooms stay within one short turn. */
    aim: [160, 260] as Span,
    spacing: 420,
    /** Debris shield: radius, and free space between it and the bloom behind it, cu. */
    shield: [16, 26] as Span,
    shieldGap: [24, 45] as Span,
    /** The shield stands in the way of a pilot who turned off the line this much earlier, cu. */
    approach: 900,
    dust: [75, 105] as Span,
  },

  cluster: {
    fromTier: 0.3,
    pieces: [3, 5] as Span,
    radius: [9, 14] as Span,
    offLine: [70, 170] as Span,
    /** Distance along z between pieces: enough to line up the next dodge, cu. */
    step: [85, 110] as Span,
    /** Largest change of dodge direction from one piece to the next, rad. */
    bend: 0.6,
  },

  goodies: {
    snacks: { count: [2, 3] as Span, amount: 0.15 },
    scrap: { count: [3, 5] as Span, amount: 5 },
    /** One dodge off a chain, cu. */
    offChain: [60, 80] as Span,
  },

  hazards: {
    disk: [6, 14] as Span,
    core: [16, 24] as Span,
    /** Disk legs reach their top count at this tier; the bulge ends there. */
    fullTier: 0.75,
    jitter: 1,
    /** Distance of a surface from the line it was hung on, cu. */
    offLine: [46, 160] as Span,
    dust: [70, 130] as Span,
    darkCloud: [80, 150] as Span,
    debris: [9, 24] as Span,
    /** Heat gathered by crossing a cloud through its middle at par speed. 1 costs a hull pip. */
    dustHeat: [0.7, 1.2] as Span,
    /** Rapidity lost by crossing a dark cloud through its middle at par speed. */
    dragDw: [0.03, 0.07] as Span,
    debrisDamage: 1,
  },

  /** Directions away from a line stay this close to horizontal, where players look first, rad. */
  tilt: 0.7,
};

export interface LegPlan {
  /** Difficulty of the systems the leg leads to. */
  tier: number;
  region: RegionId;
  /** Rapidity a par run has on this leg. Sets how strong dust and drag are. */
  parW: number;
}

/** Above this tier each true line has one obstacle to dodge (04-cruise-spec §5). */
export const hasGates = (tier: number): boolean => tier > 0.5;
export const hasClusters = (tier: number): boolean => tier >= TUNING.cluster.fromTier;

/** Hazards allowed on a leg, every rock counted. */
export function hazardRange(region: RegionId): Span {
  return isCore(region) ? TUNING.hazards.core : TUNING.hazards.disk;
}

const offset = (p: Vec3, reach: number, angle: number, dz = 0): Vec3 => ({
  x: p.x + reach * cos(angle),
  y: p.y + reach * sin(angle),
  z: p.z + dz,
});

const mix = (a: Vec3, b: Vec3, t: number): Vec3 => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
  z: lerp(a.z, b.z, t),
});

/** Whether a pilot can fly from `a` on to `b` with a gentle turn. */
const canHop = (a: Vec3, b: Vec3): boolean =>
  hypot(b.x - a.x, b.y - a.y) <= (b.z - a.z) * TUNING.maxHop;

/** 0 at both ends of 0..1, 1 in the middle. */
const arch = (t: number): number => 4 * t * (1 - t);

/** Fills an empty course, or returns null when some required piece did not fit. */
export function buildCourse(
  rng: Rng,
  course: Course,
  plan: LegPlan,
  balance: BalanceConfig,
): Course | null {
  return new Builder(rng, course, plan, balance).build();
}

class Builder {
  private readonly blooms: Vec3[] = [];
  private readonly gates: Vec3[] = [];
  /** First wisp on each true line. */
  private readonly chainStarts: Vec3[] = [];

  constructor(
    private readonly rng: Rng,
    private readonly course: Course,
    private readonly plan: LegPlan,
    private readonly balance: BalanceConfig,
  ) {}

  build(): Course | null {
    const { rng, course, plan } = this;
    const { trueLines } = course;
    const pads = this.planPads(trueLines.length);
    if (pads === null) return null;
    if (hasGates(plan.tier) && !trueLines.every((line) => this.placeGate(line))) return null;
    if (!trueLines.every((line) => this.placeTrueChain(line, pads.perLine))) return null;
    const [routePads, ...links] = pads.links;
    if (!this.placeRoute(routePads!)) return null;
    const rogues = rng.weighted(REGION_COURSE[plan.region].rogues);
    this.placeRogues(rogues, pads.blooms);
    // A bloom behind a rogue body is guarded already.
    let guarded = this.blooms.length > 1;
    while (this.blooms.length < pads.blooms) {
      if (!this.placeBloom(!guarded)) return null;
      guarded = true;
    }
    if (!links.every((count) => this.placeLink(count))) return null;
    if (!this.placeClusters()) return null;
    this.placeGoodies();
    return this.fillHazards() ? course : null;
  }

  /** Tries `place` until it succeeds; it gets the number of failures so far. */
  private attempt(place: (n: number) => boolean): boolean {
    for (let i = 0; i < TUNING.tries; i++) if (place(i)) return true;
    return false;
  }

  private span([lo, hi]: Span): number {
    return this.rng.range(lo, hi);
  }

  private count([lo, hi]: Span): number {
    return this.rng.int(lo, hi);
  }

  /** Mostly sideways, east or west. */
  private sideways(): number {
    const tilt = this.rng.range(-TUNING.tilt, TUNING.tilt);
    return this.rng.chance(0.5) ? tilt : Math.PI + tilt;
  }

  /** A point on some line, within `at` (fractions of the leg). */
  private somewhere(at: Span): Vec3 {
    const { course, rng } = this;
    return pointOn(rng.pick(course.lines), this.span(at) * course.length, course.length);
  }

  private inField(z: number): boolean {
    const f = z / this.course.length;
    return f >= TUNING.field[0] && f <= TUNING.field[1];
  }

  /** Picks one of the combinations of blooms and link chains that meet the budget. The first link is the route. */
  private planPads(lines: number): { perLine: number; blooms: number; links: number[] } | null {
    const { trueChain, fuel, route, link } = TUNING;
    const perLine = lines >= trueChain.crowdedFrom ? trueChain.padsCrowded : trueChain.pads;
    const options: Array<{ blooms: number; links: number[] }> = [];
    const consider = (blooms: number, links: number[]): void => {
      const wisps = lines * perLine + links.reduce((sum, n) => sum + n, 0);
      const total = wisps * fuel.wisp + blooms * fuel.bloom;
      if (total >= fuel.min && total <= fuel.max) options.push({ blooms, links });
    };
    for (let blooms = link.blooms[0]; blooms <= link.blooms[1]; blooms++) {
      for (let a = route.pads[0]; a <= route.pads[1]; a++) {
        consider(blooms, [a]);
        for (let b = link.pads[0]; b <= a; b++) consider(blooms, [a, b]);
      }
    }
    return options.length > 0 ? { perLine, ...this.rng.pick(options) } : null;
  }

  /** The one obstacle on a true line, with a reward for the pilot who dodges the right way. */
  private placeGate(line: CourseLine): boolean {
    const { rng, course } = this;
    const { at, radius, rewardSide, rewardAfter } = TUNING.gate;
    return this.attempt(() => {
      const p = pointOn(line, this.span(at) * course.length, course.length);
      const room = Math.min(radius[1], course.roomAt(p, line));
      if (room < radius[0]) return false;
      const rock = this.rock(p, room);
      const side = this.sideways();
      const behind = pointOn(line, p.z + this.span(rewardAfter), course.length);
      const reward = offset(behind, rewardSide, side);
      if (!course.canPickup(reward) || !course.canPlace(rock, line)) return false;
      course.hazards.push(rock);
      this.gates.push(p);
      if (rng.chance(0.5)) course.addPickup('snacks', TUNING.goodies.snacks.amount, reward);
      else course.addPickup('scrap', TUNING.goodies.scrap.amount, reward);
      return true;
    });
  }

  /** Wisps along a true line, nudged away from the level line where the two are still close. */
  private placeTrueChain(line: CourseLine, pads: number): boolean {
    const { course, rng } = this;
    const { length, levelRoom } = course;
    const { from, to, beforeGate } = TUNING.trueChain;
    const gate = this.gates[line.destination];
    const end = gate ? gate.z - beforeGate : to * length;
    const run = (pads - 1) * TUNING.wispGap;
    return this.attempt(() => {
      const start = rng.range(from * length, end - run);
      const points = Array.from({ length: pads }, (_, i) => {
        const p = pointOn(line, start + i * TUNING.wispGap, length);
        // The tilt of the line makes the true distance a little smaller than the height.
        const slope = Math.sqrt(1 + (line.y / length) * (line.y / length));
        const height = Math.max(Math.abs(p.y), levelRoom * slope);
        return { ...p, y: line.y < 0 ? -height : height };
      });
      if (!course.tryChain(points)) return false;
      this.chainStarts.push(points[0]!);
      return true;
    });
  }

  /** Rogue bodies are optional: a crowded leg may get fewer. Some have a bloom behind them. */
  private placeRogues(count: number, maxBlooms: number): void {
    const { rng, course, plan, balance } = this;
    const { rogue } = TUNING;
    const bodies = REGION_COURSE[plan.region].bodies;
    const kinds = Object.keys(bodies) as RogueBody[];
    let dwLeft = rogue.maxDw;
    for (let i = 0; i < count; i++) {
      const body = kinds[rng.weighted(kinds.map((k) => bodies[k]!))]!;
      // The bodies still to come keep their minimum.
      const reserve = (count - 1 - i) * rogue.dw.neutronStar[0];
      const [dwMin, dwMax] = rogue.dw[body];
      const flybyDw = rng.range(dwMin, Math.max(dwMin, Math.min(dwMax, dwLeft - reserve)));
      const wantsBloom = this.blooms.length < maxBlooms && rng.chance(rogue.bloomChance);
      const placed = this.attempt(() => {
        const radius = Math.min(balance.cruise.rogueMaxRadius, this.span(rogue.radius[body]));
        const ring = this.span(rogue.ring);
        const nearest = Math.max(rogue.offLine[0], radius + ring + rogue.choice);
        const angle = this.sideways();
        const line = this.somewhere(rogue.at);
        const p = offset(line, rng.range(nearest, rogue.offLine[1]), angle);
        const gap = course.lineGap(p);
        if (gap < nearest || gap > rogue.offLine[1]) return false;
        const damage = rogue.damage[body];
        const flybyRadius = radius + ring;
        const hazard: CruiseHazard = {
          kind: 'rogue',
          body,
          ...p,
          radius,
          damage,
          flybyRadius,
          flybyDw,
        };
        if (!this.fitsField(hazard)) return false;
        const out = radius + ring * this.span(rogue.bloomInRing);
        const bloom = offset(p, out, angle, this.span(rogue.bloomAfter));
        if (wantsBloom && !this.isBloomSpot(bloom)) return false;
        course.hazards.push(hazard);
        if (wantsBloom) this.addBloom(bloom);
        return true;
      });
      if (placed) dwLeft -= flybyDw;
    }
  }

  private isBloomSpot(p: Vec3): boolean {
    const { offLine, spacing } = TUNING.bloom;
    const gap = this.course.lineGap(p);
    return (
      gap >= offLine[0] &&
      gap <= offLine[1] &&
      this.inField(p.z) &&
      this.blooms.every((other) => distance(p, other) >= spacing) &&
      this.chainStarts.some((q) => canHop(p, q)) &&
      this.course.canPickup(p)
    );
  }

  private addBloom(p: Vec3): void {
    this.blooms.push(p);
    this.course.addPickup('fuel', this.balance.cruise.padBloomFuel, p);
  }

  /** A guarded bloom hides behind a rock or in the heart of a dust cloud. */
  private placeBloom(guarded: boolean): boolean {
    const { rng, course, plan } = this;
    const { at, aim, shield, shieldGap, approach, dust } = TUNING.bloom;
    const odds = REGION_COURSE[plan.region].hazards;
    return this.attempt(() => {
      const line = this.somewhere(at);
      const p = offset(line, this.span(aim), this.sideways());
      if (!this.isBloomSpot(p)) return false;
      if (guarded) {
        let guard: CruiseHazard;
        if (rng.weighted([odds.dust, odds.debris]) === 0) {
          guard = this.dustCloud(p, this.span(dust));
        } else {
          const radius = this.span(shield);
          // On the straight way to the bloom for a pilot who turns off the line `approach` earlier.
          const f = 1 - approach / line.z;
          const turn = { x: line.x * f, y: line.y * f, z: line.z * f };
          const back = (radius + this.span(shieldGap)) / distance(turn, p);
          guard = this.rock(mix(p, turn, back), radius);
        }
        if (!this.fitsField(guard)) return false;
        course.hazards.push(guard);
      }
      this.addBloom(p);
      return true;
    });
  }

  /** Lays wisps that lead to a bloom, see `TUNING.route`. */
  private placeRoute(pads: number): boolean {
    const { rng, course } = this;
    const { length, trueLines } = course;
    const { bloomAt, between, beside, lift, beforeBloom, offStart } = TUNING.route;
    return this.attempt(() => {
      const from = rng.pick(trueLines);
      const z = this.span(bloomAt) * length;
      const here = pointOn(from, z, length);
      let bloom: Vec3;
      if (trueLines.length === 1) bloom = offset(here, this.span(beside), this.sideways());
      else {
        const to = rng.pick(trueLines.filter((line) => line !== from));
        bloom = mix(here, pointOn(to, z, length), this.span(between));
        const room = course.lineGap(bloom);
        if (room < TUNING.bloom.offLine[0]) bloom.y += this.span(lift) * (rng.chance(0.5) ? 1 : -1);
      }
      if (!this.isBloomSpot(bloom)) return false;
      const lead = this.span(beforeBloom);
      const run = lead + (pads - 1) * TUNING.wispGap;
      const base = pointOn(from, z - run, length);
      if (!this.inField(base.z)) return false;
      const start = mix(
        base,
        { ...bloom, z: base.z },
        offStart / distance(base, { ...bloom, z: base.z }),
      );
      const path = Array.from({ length: pads }, (_, i) =>
        mix(start, bloom, (i * TUNING.wispGap) / run),
      );
      if (!course.tryChain(path)) return false;
      this.addBloom(bloom);
      return true;
    });
  }

  /** A chain that ties the course together: at best it leads to a bloom, or on from one. */
  private placeLink(pads: number): boolean {
    const { field, anywhere, fussyTries, chainRoom } = TUNING.link;
    return this.attempt((n) => {
      const isFussy = n < fussyTries;
      const points = this.linkPath(pads, isFussy ? field : anywhere);
      if (points === null) return false;
      const [first, last] = [points[0]!, points[pads - 1]!];
      const leadsOn = this.blooms.some((b) => canHop(last, b) || canHop(b, first));
      return (leadsOn || !isFussy) && this.course.tryChain(points, chainRoom);
    });
  }

  /** Wisps from one true line across to another, or out and back when there is no other to reach. */
  private linkPath(pads: number, field: Span): Vec3[] | null {
    const { rng } = this;
    const { length, trueLines } = this.course;
    const { share, minGap, maxSlant, detour, detourEnds, lift } = TUNING.link;
    const run = (pads - 1) * TUNING.wispGap;
    const from = rng.pick(trueLines);
    const start = rng.range(field[0] * length, field[1] * length - run);
    if (trueLines.length === 1) {
      const angle = this.sideways();
      const reach = this.span(detour);
      return Array.from({ length: pads }, (_, i) => {
        const out = reach * lerp(detourEnds, 1, arch(i / (pads - 1)));
        return offset(pointOn(from, start + i * TUNING.wispGap, length), out, angle);
      });
    }
    const to = rng.pick(trueLines.filter((line) => line !== from));
    const middle = start + run / 2;
    const gap = distance(pointOn(from, middle, length), pointOn(to, middle, length));
    const width = gap * (share[1] - share[0]);
    if (gap < minGap || width > run * maxSlant) return null;
    // The run along z shrinks, so that the wisps stay one gap apart along the slanted path.
    const forward = Math.sqrt(run * run - width * width);
    const rise = rng.range(-lift, lift);
    return Array.from({ length: pads }, (_, i) => {
      const t = i / (pads - 1);
      const z = middle + (t - 0.5) * forward;
      const across = lerp(share[0], share[1], t);
      const p = mix(pointOn(from, z, length), pointOn(to, z, length), across);
      return { ...p, y: p.y + rise * arch(t) };
    });
  }

  /** Debris in a row, each piece one dodge from the last, so that smashing one sets up the next. */
  private placeClusters(): boolean {
    const { rng, course, plan, balance } = this;
    const { pieces, radius, offLine, step, bend } = TUNING.cluster;
    if (!hasClusters(plan.tier)) return true;
    for (let n = REGION_COURSE[plan.region].clusters; n > 0; n--) {
      const placed = this.attempt(() => {
        let p = offset(this.somewhere(TUNING.field), this.span(offLine), this.sideways());
        let angle = this.sideways();
        const group: CruiseHazard[] = [];
        for (let i = this.count(pieces); i > 0; i--) {
          const rock = this.rock(p, this.span(radius));
          if (!this.fitsField(rock)) return false;
          group.push(rock);
          p = offset(p, balance.cruise.dodgeDistance, angle, this.span(step));
          angle += rng.range(-bend, bend);
        }
        course.hazards.push(...group);
        return true;
      });
      if (!placed) return false;
    }
    return true;
  }

  private placeGoodies(): void {
    const { rng, course } = this;
    for (const kind of ['snacks', 'scrap'] as const) {
      const { count, amount } = TUNING.goodies[kind];
      for (let n = this.count(count); n > 0; n--) {
        this.attempt(() => {
          const pad = rng.pick(course.chainPads);
          const p = offset(pad, this.span(TUNING.goodies.offChain), this.sideways());
          return course.tryPickup(kind, amount, p);
        });
      }
    }
  }

  /** Tops the leg up with the region's ordinary hazards. False when the leg ends up outside its range. */
  private fillHazards(): boolean {
    const { rng, course, plan } = this;
    const tuning = TUNING.hazards;
    const [least, most] = hazardRange(plan.region);
    if (course.hazards.length > most) return false;
    const density = isCore(plan.region) ? rng.float() : Math.min(1, plan.tier / tuning.fullTier);
    const jitter = rng.int(-tuning.jitter, tuning.jitter);
    const target = clamp(Math.round(lerp(least, most, density)) + jitter, least, most);
    const odds = REGION_COURSE[plan.region].hazards;
    const kinds = ['dust', 'darkCloud', 'debris'] as const;
    while (course.hazards.length < target) {
      const placed = this.attempt(() => {
        const kind = kinds[rng.weighted(kinds.map((k) => odds[k]))]!;
        const radius = this.span(tuning[kind]);
        const reach = radius + this.span(tuning.offLine);
        const p = offset(this.somewhere(TUNING.field), reach, this.sideways());
        const hazard =
          kind === 'dust'
            ? this.dustCloud(p, radius)
            : kind === 'darkCloud'
              ? this.darkCloud(p, radius)
              : this.rock(p, radius);
        if (!this.fitsField(hazard)) return false;
        course.hazards.push(hazard);
        return true;
      });
      if (!placed) return course.hazards.length >= least;
    }
    return true;
  }

  /** Room around the lines, the other hazards and the landing spots of the dodge gates. */
  private fitsField(hazard: CruiseHazard): boolean {
    return (
      this.inField(hazard.z) &&
      this.gates.every((gate) => distance(gate, hazard) >= hazard.radius + TUNING.gate.landing) &&
      this.course.canPlace(hazard)
    );
  }

  private rock(p: Vec3, radius: number): CruiseHazard {
    return { kind: 'debris', ...p, radius, damage: TUNING.hazards.debrisDamage };
  }

  /** Seconds a par ship needs to cross a cloud through its middle. */
  private crossing(radius: number): number {
    const { speedFloor } = this.balance.cruise;
    return (2 * radius) / (C_CU * (speedFloor + (1 - speedFloor) * tanh(this.plan.parW)));
  }

  private dustCloud(p: Vec3, radius: number): CruiseHazard {
    const heat = this.span(TUNING.hazards.dustHeat) / Math.sqrt(cosh(this.plan.parW));
    return { kind: 'dust', ...p, radius, heatRate: heat / this.crossing(radius) };
  }

  private darkCloud(p: Vec3, radius: number): CruiseHazard {
    const dragK = this.span(TUNING.hazards.dragDw) / this.crossing(radius);
    return { kind: 'darkCloud', ...p, radius, dragK };
  }
}
