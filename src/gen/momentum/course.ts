import { C_CU, SHIP_RADIUS_CU } from '@/contracts/units';
import { cos, lerp, sin, TAU, tanh } from '@/core/dmath';
import { derive, makeRng } from '@/core/prng';
import type { momentum } from '@/sim';

type FlightLeg = ReturnType<typeof momentum.makeLeg>;
type FlightRock = FlightLeg['rocks'][number];
type FlightGate = FlightLeg['gates'][number];
type Rng = ReturnType<typeof makeRng>;
type Span = readonly [number, number];

interface Point {
  x: number;
  y: number;
  z: number;
}

type Rock = Point & { radius: number };
interface Drift {
  vx: number;
  vy: number;
}

/** A clear way through a belt. */
interface Gap {
  /** Its middle at a distance along the leg. */
  at: (z: number) => Point;
  radius: number;
  isWide: boolean;
}

/** Follows section 6 of the feel spec, from the start to the destination gate. All lengths in cu. */
const TUNING = {
  length: 6000,
  destinationRadius: 110,
  /** A line of fuel wisps straight ahead, to try the thrust on. */
  opening: [150, 270, 390, 510],

  /**
   * The way from gate to gate is clear this far before and behind each gate, by so much on every side. Right
   * behind a gate there is nothing at all for a moment: every ship needs it to turn.
   */
  approach: { length: 520, room: 45, behind: 300 },
  /** Distance of each speed gate along the leg and off the axis. They get tighter: a ship that only coasts still passes through the first one, off its centre. */
  gates: [
    { z: 900, out: [40, 50] as Span, radius: 70 },
    { z: 2700, out: [130, 200] as Span, radius: 55 },
    { z: 4700, out: [130, 200] as Span, radius: 45 },
  ],
  /** How far a gate strays round the axis from where it should be, rad. */
  stray: 0.5,
  /** Wisps on the way to the first gate, as shares of the way there from where the opening ends. */
  lead: [0.35, 0.6, 0.85],

  /** Wisps along the way through the second belt, as shares of its depth. */
  through: [0.05, 0.3, 0.7, 0.95],

  /**
   * Belts of big rocks across the whole corridor, so that every line a ship can be on has to cross them. The way
   * from gate to gate leads through a tight gap with a boost orb in it. Wide gaps lie farther out: the safe way
   * costs fuel, the fast way costs nerve.
   */
  belts: [
    { z: [1380, 1800] as Span, count: 32 },
    { z: [3100, 3550] as Span, count: 36 },
  ],
  belt: {
    /** How far from the axis the middles of the rocks lie at most. */
    reach: 550,
    radius: [40, 90] as Span,
    /** Free space between two of them. */
    room: 16,
    /** Places tried for each rock. It takes the one farthest from the others, so that no hole is left by chance. */
    spread: 6,
    tight: [30, 40] as Span,
    wide: { count: 2, radius: [62, 80] as Span, out: [230, 400] as Span },
  },
  /** Small rocks that drift through the gaps of the belts just when ships come by. */
  crossers: {
    tight: 1,
    wide: 3,
    radius: [12, 24] as Span,
    speed: [14, 34] as Span,
    /** How far from the middle of the gap they pass, as a share of its radius. */
    off: 0.6,
    /** Ships arrive early or late by up to this share of the time, and so do they. */
    lateness: 0.08,
  },
  /** A few rocks between the belts, some on the move, so that no line is empty for long. */
  strays: {
    z: [
      [1900, 2680],
      [3650, 4680],
    ] as Span[],
    count: 32,
    reach: 480,
    radius: [30, 68] as Span,
    drifting: 0.5,
    speed: [8, 24] as Span,
  },
  /** Slow big rocks round the last stretch. */
  doorway: { z: [5100, 5600] as Span, count: 6, out: [20, 200] as Span, radius: [40, 70] as Span },

  /** Rapidity of the ship the drifting rocks are timed for: a little above the 0.8 it enters with. */
  parW: 0.85,
  speedFloor: 0.55,
  /** Free space round gates, wisps and orbs, and between two rocks when the ship gets there, cu. */
  room: 24,
  rockRoom: 40,
  tries: 40,
};

const NAMES = ['Vega Vista', 'Port Cinder', 'Halfway Halo', 'Tin Lantern', 'Old Meridian'];

/**
 * One flight for the momentum prototype. The same seed and density always give the same one. `density` scales the
 * number of rocks from 0.5 to 2. Gates, wisps and orbs stay where they are.
 */
export function makeCourse(seed: number, density = 1): FlightLeg {
  return new Builder(makeRng(derive(seed, 'momentum-course')), density).build(seed);
}

class Builder {
  private readonly rocks: FlightRock[] = [];
  /** Where each rock is when a ship gets there. */
  private readonly meetings: Rock[] = [];
  private readonly wisps: Point[] = [];
  private readonly orbs: Point[] = [];
  private readonly gates: FlightGate[] = [];

  constructor(
    private readonly rng: Rng,
    private readonly density: number,
  ) {}

  build(seed: number): FlightLeg {
    const { rng } = this;
    const { length, destinationRadius, belts, strays } = TUNING;
    const name = rng.pick(NAMES);
    this.placeGates();
    this.placeWisps();
    const gaps = belts.map(({ z }) => this.placeGaps(z));

    // Each group draws its own numbers, so that more rocks of one kind do not move the others.
    belts.forEach((belt, i) => {
      this.fillBelt(rng.fork(`belt ${i}`), belt, gaps[i]!);
      this.crossGaps(rng.fork(`crossers ${i}`), belt.z, gaps[i]!);
    });
    this.placeDoorway(rng.fork('doorway'));
    strays.z.forEach((z, i) => {
      this.placeStrays(rng.fork(`strays ${i}`), z);
    });

    const destination = { x: 0, y: 0, z: length, radius: destinationRadius, name };
    const rocks = [...this.rocks].sort((a, b) => a.z - b.z);
    const { wisps, orbs, gates } = this;
    return { seed, length, rocks, wisps, orbs, gates, destination };
  }

  /** One to a side, one low on the other side, one high on the first side. */
  private placeGates(): void {
    const { rng } = this;
    const right = rng.chance(0.5) ? 0 : TAU / 2;
    const left = right === 0 ? TAU / 2 : 0;
    // A turn of an eighth, down for the second gate and up for the third.
    const eighth = TAU / 8;
    const lower = left === 0 ? -eighth : eighth;
    const upper = right === 0 ? eighth : -eighth;
    const angles = [right, left + lower, right + upper];
    TUNING.gates.forEach(({ z, out, radius }, i) => {
      const turn = rng.range(-TUNING.stray, TUNING.stray);
      const p = beside({ x: 0, y: 0, z }, rng.range(...out), angles[i]! + turn);
      this.gates.push({ ...p, radius });
    });
  }

  private placeWisps(): void {
    const { opening, lead, through } = TUNING;
    for (const z of opening) this.wisps.push({ x: 0, y: 0, z });
    const from = { x: 0, y: 0, z: opening.at(-1)! };
    for (const share of lead) this.wisps.push(mix(from, this.gates[0]!, share));
    for (const share of through) {
      this.wisps.push(this.onRoute(lerp(...TUNING.belts[1]!.z, share)));
    }
  }

  /** One tight gap on the way from gate to gate, with a boost orb in it, and wide ones farther out. */
  private placeGaps(z: Span): Gap[] {
    const { rng } = this;
    const { tight, wide } = TUNING.belt;
    const middle = lerp(...z, 0.5);
    const onRoute = this.onRoute(middle);
    this.orbs.push(onRoute);
    const gaps: Gap[] = [
      { at: (d) => this.onRoute(d), radius: rng.range(...tight), isWide: false },
    ];
    const first = rng.range(0, TAU);
    for (let i = 0; i < wide.count; i++) {
      const angle = first + (TAU * (i + rng.range(-0.2, 0.2))) / wide.count;
      const p = beside({ x: 0, y: 0, z: middle }, rng.range(...wide.out), angle);
      gaps.push({ at: (d) => ({ ...p, z: d }), radius: rng.range(...wide.radius), isWide: true });
    }
    return gaps;
  }

  /** The way from gate to gate and on to the destination. */
  private onRoute(z: number): Point {
    const stops = [{ x: 0, y: 0, z: 0 }, ...this.gates, { x: 0, y: 0, z: TUNING.length }];
    const i = Math.max(
      1,
      stops.findIndex((p) => p.z >= z),
    );
    const [a, b] = [stops[i - 1]!, stops[i]!];
    return mix(a, b, (z - a.z) / (b.z - a.z));
  }

  /** Fractions are left to chance, so that half the density gives half the flights a lone rock. */
  private scaled(rng: Rng, count: number): number {
    return Math.floor(count * this.density + rng.float());
  }

  /** The first rock lies across the straight line to the destination, the others all over the corridor. */
  private fillBelt(rng: Rng, { z, count }: { z: Span; count: number }, gaps: readonly Gap[]): void {
    const { reach, radius: size, room, spread } = TUNING.belt;
    const placed: Rock[] = [];
    const isFree = (p: Rock) =>
      gaps.every((gap) => across(p, gap.at(p.z)) > gap.radius + p.radius) &&
      placed.every((other) => distance(p, other) > p.radius + other.radius + room);
    this.attempt(() => {
      const radius = rng.range(...size);
      const centre = { x: 0, y: 0, z: rng.range(...z) };
      const p = { ...beside(centre, radius * 0.8 * rng.float(), rng.range(0, TAU)), radius };
      if (!isFree(p) || !this.place(p, radius)) return false;
      placed.push(p);
      return true;
    });
    for (let i = this.scaled(rng, count) - 1; i > 0; i--) {
      let best: Rock | null = null;
      let widest = 0;
      for (let k = 0; k < spread; k++) {
        const radius = rng.range(...size);
        const centre = { x: 0, y: 0, z: rng.range(...z) };
        const p = { ...beside(centre, reach * Math.sqrt(rng.float()), rng.range(0, TAU)), radius };
        if (!isFree(p)) continue;
        const apart = Math.min(...placed.map((o) => across(p, o) - o.radius - radius));
        if (best !== null && apart <= widest) continue;
        best = p;
        widest = apart;
      }
      if (best && this.place(best, best.radius)) placed.push(best);
    }
  }

  private crossGaps(rng: Rng, z: Span, gaps: readonly Gap[]): void {
    const { crossers } = TUNING;
    for (const gap of gaps) {
      const wanted = this.scaled(rng, gap.isWide ? crossers.wide : crossers.tight);
      for (let i = 0; i < wanted; i++) {
        this.attempt(() => {
          const radius = rng.range(...crossers.radius);
          const middle = gap.at(lerp(...z, (i + rng.float()) / wanted));
          const p = beside(middle, gap.radius * crossers.off * rng.float(), rng.range(0, TAU));
          const late = 1 + rng.range(-crossers.lateness, crossers.lateness);
          return this.place(p, radius, slide(rng, crossers.speed), late);
        });
      }
    }
  }

  private placeStrays(rng: Rng, z: Span): void {
    const { count, reach, radius: size, drifting, speed } = TUNING.strays;
    const wanted = this.scaled(rng, count);
    for (let i = 0; i < wanted; i++) {
      this.attempt(() => {
        const centre = { x: 0, y: 0, z: lerp(...z, (i + rng.float()) / wanted) };
        const p = beside(centre, reach * rng.float(), rng.range(0, TAU));
        const drift = rng.chance(drifting) ? slide(rng, speed) : undefined;
        return this.place(p, rng.range(...size), drift);
      });
    }
  }

  private placeDoorway(rng: Rng): void {
    const { z, count, out, radius } = TUNING.doorway;
    const first = rng.range(0, TAU);
    const wanted = this.scaled(rng, count);
    for (let i = 0; i < wanted; i++) {
      this.attempt(() => {
        const centre = { x: 0, y: 0, z: lerp(...z, (i + rng.float()) / wanted) };
        const size = rng.range(...radius);
        const at = beside(centre, size + rng.range(...out), first + (TAU * i) / wanted);
        return this.place(at, size);
      });
    }
  }

  private attempt(place: () => boolean): void {
    for (let i = 0; i < TUNING.tries; i++) if (place()) return;
  }

  /** Puts a rock where it is at `at` when a ship gets there, unless a gate, a pickup or another rock is too near. */
  private place(at: Point, radius: number, drift: Drift = { vx: 0, vy: 0 }, late = 1): boolean {
    const reach = radius + SHIP_RADIUS_CU + TUNING.room;
    const isDrifting = drift.vx !== 0 || drift.vy !== 0;
    if (this.gates.some((g) => distance(at, g) < reach + g.radius)) return false;
    const isInApproach =
      this.gates.some((g) => Math.abs(at.z - g.z) < TUNING.approach.length) &&
      across(at, this.onRoute(at.z)) < radius + TUNING.approach.room;
    const isBehindGate = this.gates.some(
      (g) => at.z + radius > g.z && at.z - radius < g.z + TUNING.approach.behind,
    );
    if (isInApproach || isBehindGate) return false;
    if ([...this.wisps, ...this.orbs].some((o) => distance(at, o) < reach)) return false;
    // Rocks of a belt stand closer together than this, and see to it themselves.
    const isCrowded =
      isDrifting &&
      this.meetings.some((o) => distance(at, o) < radius + o.radius + TUNING.rockRoom);
    if (isCrowded) return false;
    const { parW, speedFloor } = TUNING;
    const t = (late * at.z) / (C_CU * (speedFloor + (1 - speedFloor) * tanh(parW)));
    const { vx, vy } = drift;
    this.rocks.push({ x: at.x - vx * t, y: at.y - vy * t, z: at.z, radius, vx, vy, vz: 0 });
    this.meetings.push({ ...at, radius });
    return true;
  }
}

function slide(rng: Rng, speed: Span): Drift {
  const v = rng.range(...speed);
  const angle = rng.range(0, TAU);
  return { vx: v * cos(angle), vy: v * sin(angle) };
}

const beside = ({ x, y, z }: Point, out: number, angle: number): Point => ({
  x: x + out * cos(angle),
  y: y + out * sin(angle),
  z,
});

const mix = (a: Point, b: Point, t: number): Point => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
  z: lerp(a.z, b.z, t),
});

function across(a: Point, b: Point): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function distance(a: Point, b: Point): number {
  const flat = across(a, b);
  return Math.sqrt(flat * flat + (a.z - b.z) * (a.z - b.z));
}
