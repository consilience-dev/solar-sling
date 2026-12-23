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

/** Follows section 6 of the feel spec, from the start to the destination gate. All lengths in cu. */
const TUNING = {
  length: 6000,
  destinationRadius: 80,
  /** A line of fuel wisps straight ahead, to try the thrust on. */
  opening: [150, 270, 390, 510],

  gateRadius: 40,
  /** Distance of each speed gate along the leg and off the axis. */
  gates: [
    { z: 900, out: [110, 170] as Span },
    { z: 2700, out: [130, 200] as Span },
    { z: 4700, out: [130, 200] as Span },
  ],
  /** How far a gate strays round the axis from where it should be, rad. */
  stray: 0.5,
  /** Wisps on the way to the first gate, as shares of the way there from where the opening ends. */
  lead: [0.35, 0.6, 0.85],

  /** Wisps along the way through the second field, as shares of its length. */
  through: [0.15, 0.35, 0.75, 0.95],
  /** Boost orbs deep in the second field, as shares of its length, and how far off the way through. */
  deep: { at: [0.3, 0.65], jitter: 0.08, out: [60, 120] as Span },

  /** The first field, with one gap on the far side from where the drift of gate 1 carries the ship. */
  first: {
    z: [1300, 2300] as Span,
    count: 18,
    reach: 260,
    radius: [10, 28] as Span,
    gapOut: [70, 110] as Span,
    gapRadius: [30, 40] as Span,
  },
  /** The second field, denser and with more of it on the move. */
  second: {
    z: [3100, 4300] as Span,
    count: 30,
    reach: 280,
    radius: [12, 34] as Span,
  },
  /** Slow big rocks round the last stretch. */
  doorway: { z: [5100, 5600] as Span, count: 4, out: [50, 130] as Span, radius: [40, 62] as Span },

  /**
   * Rocks that stand or drift right where ships fly: on the straight line to the destination, and on the way
   * from gate to gate. The others are scenery. These are the danger.
   */
  threats: {
    axis: { first: 1, second: 1, doorway: 1 },
    route: { first: 1, second: 3 },
    /** The first of them comes soon, about eight seconds after the start. */
    early: [1200, 1450] as Span,
    radius: [30, 48] as Span,
    /** How far from the line they pass, as a share of their radius. */
    off: [0.2, 0.5] as Span,
    /**
     * Behind most rocks on the straight line stands another, where a ship ends up that dodges the first and then
     * lets itself slide: this many seconds later, for a slide of so many cu/s that began so long before.
     */
    second: {
      odds: 1,
      after: [1.2, 1.9] as Span,
      slide: 70,
      before: 0.6,
      radius: [34, 50] as Span,
    },
    /** All other rocks keep this far from the straight line, cu. */
    clear: 10,
    /** Share of them that drift. */
    drifting: 0.6,
    /** Ships arrive early or late by up to this share of the time, so the drifting ones do too. */
    lateness: 0.05,
  },
  /** cu per second of the course clock. */
  drift: [10, 34] as Span,
  driftShare: { first: 0.3, second: 0.6 },

  /** Rapidity of the ship the drifting rocks are timed for: a little above the 0.8 it enters with. */
  parW: 0.85,
  speedFloor: 0.55,
  /** Its speed along the leg on the player's clock, cu/s. */
  rush: 170,
  /** Free space round gates, wisps and orbs, and between two rocks when the ship gets there, cu. */
  room: 24,
  rockRoom: 34,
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
  private readonly meetings: Array<Point & { radius: number }> = [];
  private readonly wisps: Point[] = [];
  private readonly orbs: Point[] = [];
  private readonly gates: FlightGate[] = [];

  constructor(
    private readonly rng: Rng,
    private readonly density: number,
  ) {}

  build(seed: number): FlightLeg {
    const { rng } = this;
    const { length, destinationRadius } = TUNING;
    const name = rng.pick(NAMES);
    const side = this.placeGates();
    this.placeWisps();
    const gap = this.placeGap(side);

    // Each group draws its own numbers, so that more rocks of one kind do not move the others.
    this.placeThreats(rng.fork('threats'));
    this.fill(rng.fork('first'), TUNING.first, TUNING.driftShare.first, gap);
    this.fill(rng.fork('second'), TUNING.second, TUNING.driftShare.second, null);
    this.placeDoorway(rng.fork('doorway'));

    const destination = { x: 0, y: 0, z: length, radius: destinationRadius, name };
    const rocks = [...this.rocks].sort((a, b) => a.z - b.z);
    return {
      seed,
      length,
      rocks,
      wisps: this.wisps,
      orbs: this.orbs,
      gates: this.gates,
      destination,
    };
  }

  /** One to a side, one low on the other side, one high on the first side. Returns the first side. */
  private placeGates(): number {
    const { rng } = this;
    const right = rng.chance(0.5) ? 0 : TAU / 2;
    const left = right === 0 ? TAU / 2 : 0;
    // A turn of an eighth, down for the second gate and up for the third.
    const eighth = TAU / 8;
    const lower = left === 0 ? -eighth : eighth;
    const upper = right === 0 ? eighth : -eighth;
    const angles = [right, left + lower, right + upper];
    const first = rng.range(-TUNING.stray, TUNING.stray);
    TUNING.gates.forEach(({ z, out }, i) => {
      const turn = i === 0 ? first : rng.range(-TUNING.stray, TUNING.stray);
      const p = beside({ x: 0, y: 0, z }, rng.range(...out), angles[i]! + turn);
      this.gates.push({ ...p, radius: TUNING.gateRadius });
    });
    return right + first;
  }

  private placeWisps(): void {
    const { opening, lead, through } = TUNING;
    for (const z of opening) this.wisps.push({ x: 0, y: 0, z });
    const from = { x: 0, y: 0, z: opening.at(-1)! };
    for (const share of lead) this.wisps.push(mix(from, this.gates[0]!, share));
    for (const share of through) {
      this.wisps.push(this.onRoute(lerp(...TUNING.second.z, share)));
    }
  }

  /** The way through the first field, with a boost orb at its edge. Two more lie deep in the second. */
  private placeGap(side: number): Point & { radius: number } {
    const { rng } = this;
    const { z, gapOut, gapRadius } = TUNING.first;
    const radius = rng.range(...gapRadius);
    const middle = { x: 0, y: 0, z: (z[0] + z[1]) / 2 };
    const gap = beside(middle, rng.range(...gapOut), side + TAU / 2 + rng.range(-0.5, 0.5));
    this.orbs.push(beside(gap, radius * 0.8, rng.range(0, TAU)));
    const { at, jitter, out } = TUNING.deep;
    for (const share of at) {
      const deep = this.onRoute(lerp(...TUNING.second.z, share + rng.range(-jitter, jitter)));
      this.orbs.push(beside(deep, rng.range(...out), rng.range(0, TAU)));
    }
    return { ...gap, radius };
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

  private placeThreats(rng: Rng): void {
    const { axis, route, clear, early } = TUNING.threats;
    const places = ['first', 'second', 'doorway'] as const;
    for (const place of places) {
      this.inTurn(rng, place === 'first' ? early : TUNING[place].z, axis[place], (z) =>
        this.threaten(rng, { x: 0, y: 0, z }),
      );
    }
    for (const place of ['first', 'second'] as const) {
      this.inTurn(rng, TUNING[place].z, route[place], (z) => {
        const line = this.onRoute(z);
        const radius = rng.range(...TUNING.threats.radius);
        const isApart = across(line, { x: 0, y: 0, z }) > 2 * radius + clear;
        return isApart && this.placeOn(rng, line, radius) !== null;
      });
    }
  }

  /** Spreads rocks over a stretch, one after the other. */
  private inTurn(rng: Rng, span: Span, count: number, place: (z: number) => boolean): void {
    const wanted = this.scaled(rng, count);
    for (let i = 0; i < wanted; i++) {
      this.attempt(() => place(lerp(...span, (i + rng.float()) / wanted)));
    }
  }

  /** A rock across a line that somebody flies. Returns the direction from the rock to the line. */
  private placeOn(rng: Rng, line: Point, radius: number): number | null {
    const { off, drifting, lateness } = TUNING.threats;
    const angle = rng.range(0, TAU);
    const at = beside(line, radius * rng.range(...off), angle + TAU / 2);
    const late = 1 + rng.range(-lateness, lateness);
    return this.place(rng, at, radius, rng.chance(drifting), late) ? angle : null;
  }

  /** A rock on the straight line, and often a second one that waits for whoever dodges the first. */
  private threaten(rng: Rng, line: Point): boolean {
    const { radius: size, second } = TUNING.threats;
    const away = this.placeOn(rng, line, rng.range(...size));
    if (away === null) return false;
    if (rng.chance(second.odds)) {
      this.attempt(() => {
        const after = rng.range(...second.after);
        const z = line.z + after * TUNING.rush;
        const at = beside({ x: 0, y: 0, z }, second.slide * (second.before + after), away);
        return this.place(rng, at, rng.range(...second.radius), false);
      });
    }
    return true;
  }

  private fill(
    rng: Rng,
    { z, count, reach, radius: size }: { z: Span; count: number; reach: number; radius: Span },
    driftShare: number,
    gap: (Point & { radius: number }) | null,
  ): void {
    for (let i = this.scaled(rng, count); i > 0; i--) {
      this.attempt(() => {
        const radius = rng.range(...size);
        const centre = { x: 0, y: 0, z: rng.range(...z) };
        const at = beside(centre, reach * Math.sqrt(rng.float()), rng.range(0, TAU));
        if (gap && across(at, gap) < gap.radius + radius) return false;
        // The danger on the straight line is rationed. More of it by chance would wreck whoever is careless.
        if (across(at, centre) < radius + TUNING.threats.clear) return false;
        return this.place(rng, at, radius, rng.chance(driftShare));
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
        const at = beside(centre, size + rng.range(...out) / 2, first + (TAU * i) / wanted);
        return this.place(rng, at, size, false);
      });
    }
  }

  private attempt(place: () => boolean): void {
    for (let i = 0; i < TUNING.tries; i++) if (place()) return;
  }

  /** Puts a rock where it is at `at` when a ship gets there, unless a gate, a pickup or another rock is too near. */
  private place(rng: Rng, at: Point, radius: number, drifts: boolean, late = 1): boolean {
    const reach = radius + SHIP_RADIUS_CU + TUNING.room;
    if (this.gates.some((g) => distance(at, g) < reach + g.radius)) return false;
    if ([...this.wisps, ...this.orbs].some((o) => distance(at, o) < reach)) return false;
    const isCrowded = this.meetings.some(
      (other) => distance(at, other) < radius + other.radius + TUNING.rockRoom,
    );
    if (isCrowded) return false;
    const speed = drifts ? rng.range(...TUNING.drift) : 0;
    const angle = rng.range(0, TAU);
    const [vx, vy] = [speed * cos(angle), speed * sin(angle)];
    const { parW, speedFloor } = TUNING;
    const t = (late * at.z) / (C_CU * (speedFloor + (1 - speedFloor) * tanh(parW)));
    this.rocks.push({ x: at.x - vx * t, y: at.y - vy * t, z: at.z, radius, vx, vy, vz: 0 });
    this.meetings.push({ ...at, radius });
    return true;
  }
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
