import { atan2, cos, PI, sin } from '@/core/dmath';
import type { momentum } from '@/sim';

type Vec = [x: number, y: number, z: number];
type Surface = momentum.FlightSurface;
type Opening = NonNullable<Surface['openings']>[number];

/**
 * A canyon of Noctis Labyrinthus, the Labyrinth of Night, on Mars. 1 cu is 5 m, so the saucer has its true size, the
 * canyon is 1.9 km deep, and 200 cu/s is 1 km a second. The ship enters over the plain, at y = 0.
 */
const TUNING = {
  /** Heights of the plain, of the ledge halfway down, and of the floor. */
  rim: -150,
  ledge: -310,
  floor: -520,
  /** The way down the middle, from the head of the canyon. Widths are those under the ledge and over it. */
  head: { z: 300 },
  sections: [
    { kind: 'straight', length: 1000, low: 300, high: 440 },
    { kind: 'bend', radius: 480, turn: 90, low: 300, high: 440 },
    { kind: 'straight', length: 350, low: 300, high: 440 },
    // The wreck lies here.
    { kind: 'straight', length: 950, low: 300, high: 440 },
    { kind: 'bend', radius: 360, turn: -120, low: 260, high: 380 },
    // The three bridges.
    { kind: 'straight', length: 900, low: 260, high: 380 },
    { kind: 'bend', radius: 340, turn: 100, low: 260, high: 380 },
    { kind: 'straight', length: 250, low: 260, high: 380 },
    { kind: 'basin', radius: 520, turn: -40, high: 60, needle: 90, round: 215 },
    // It ends at a wall with the mouth of the tunnel in it.
    { kind: 'straight', length: 320, low: 260, high: 380 },
    { kind: 'tunnel', length: 700, radius: 75, y: -415 },
    { kind: 'straight', length: 450, low: 320, high: 440 },
    { kind: 'bend', radius: 520, turn: 45, low: 320, high: 440 },
    { kind: 'straight', length: 600, low: 380, high: 520 },
    // The gate stands at its near side, with the sun behind it.
    { kind: 'basin', radius: 700, turn: null, high: 80, needle: 0, round: 0 },
  ] as Section[],
  /** The needle in the middle of the round chamber stands so far over the plain. */
  needleOver: 60,
  /** Neighbouring pieces of rock overlap by this much, so that there is no crack to slip through. */
  overlap: 0.5,
  /** The face where the canyon widens goes on so far into the rock beside it. */
  tuck: 14,
  /** Natural bridges: the section they are in, how far along it, how thick along the way, and from where to where. */
  bridges: [
    { section: 5, at: 200, thick: 70, from: -365, to: -240 },
    { section: 5, at: 470, thick: 80, from: -520, to: -400 },
    { section: 5, at: 790, thick: 70, from: -300, to: -160 },
  ],
  /** The hulls of the wreck, by how far along its section they begin, and how far to the right of the middle. */
  wreck: {
    section: 3,
    /** Two walls that face each other, to swing and bounce between. */
    walls: { from: 90, length: 330, apart: 116, height: 130, y: -430 },
    /** A deck and a ceiling over it. The way between is on its back or on its belly. */
    decks: { from: 500, length: 200, apart: 100, width: 130, y: -470 },
    /** Half a pipe, open to the sky. */
    trough: { from: 740, length: 200, radius: 85, y: -480 },
  },
  /**
   * Mars pulls with 3.71 m/s², all the way down, which is 0.742 cu/s². Its middle is far below. A stronger pull is the
   * same Mars seen faster than it happens: at n times the speed every push looks n² times as strong. So 20 is a flight
   * seen 5.2 times as fast, of a ship with an engine of 2.3 g, and not of one with 61 g.
   */
  pull: { mars: 0.742, usual: 20, depth: 680_000 },
  /**
   * The way that the rings lead: where on which section, 0 to 1, how far to the right, and how high. Those with a radius
   * have a ring, and the others only steer the ghosts.
   */
  way: [
    { section: 0, share: 0.12, side: 0, y: -90, ring: 65 },
    { section: 0, share: 0.7, side: 0, y: -290, ring: 60 },
    { section: 1, share: 0.1, side: -30, y: -340 },
    { section: 1, share: 0.55, side: 40, y: -350, ring: 60 },
    { section: 1, share: 0.95, side: 10, y: -340 },
    { section: 3, share: 0.1, side: 0, y: -290, ring: 60 },
    { section: 3, share: 0.85, side: 20, y: -290, ring: 60 },
    { section: 4, share: 0.5, side: -40, y: -350, ring: 60 },
    { section: 5, share: 0.05, side: 0, y: -430 },
    { section: 5, share: 0.25, side: 0, y: -450, ring: 50 },
    { section: 5, share: 0.52, side: 0, y: -340, ring: 50 },
    { section: 5, share: 0.86, side: 0, y: -395, ring: 50 },
    { section: 6, share: 0.5, side: 30, y: -390, ring: 60 },
    { section: 7, share: 0.5, side: 0, y: -390 },
    { section: 8, share: 0.5, side: 0, y: -390, ring: 60 },
    { section: 9, share: 0.3, side: 0, y: -415 },
    { section: 10, share: 0, side: 0, y: -415 },
    { section: 10, share: 1, side: 0, y: -415 },
    { section: 11, share: 0.6, side: 0, y: -390, ring: 60 },
    { section: 12, share: 0.5, side: 20, y: -350, ring: 60 },
    { section: 13, share: 0.9, side: 0, y: -300 },
  ] as Stop[],
  /** Rings beside the way, for whoever does more than the way asks. */
  bonus: [
    // Along the outer wall of the first bend, a field's reach off the rock.
    { section: 1, share: 0.5, side: -112, y: -400, ring: 26 },
    // Between the two walls, between the decks, and low in the trough.
    { section: 3, share: 0.27, side: 0, y: -430, ring: 40 },
    { section: 3, share: 0.63, side: 0, y: -420, ring: 36 },
    { section: 3, share: 0.88, side: 0, y: -440, ring: 34 },
    // The outer wall again, up over the ledge.
    { section: 6, share: 0.5, side: -162, y: -230, ring: 26 },
    // On the far side of the needle.
    { section: 8, share: 0.5, side: 430, y: -370, ring: 45 },
    { section: 10, share: 0.5, side: 0, y: -415, ring: 45 },
  ] as Stop[],
  gate: { ahead: 160, y: -300, radius: 95 },
  /** Fuel along the way, one every so many cu. */
  wisps: { from: 300, every: 260 },
  /** How far over the plain a ship may climb, and how far past the canyon it may go, before a current turns it back. */
  room: { up: 420, aside: 700, plain: 3000 },
  /** The careful ghost's time and a quarter more, s. */
  par: 80,
  /** One stop every so many cu, and what each ghost does: its speed, its push in bends, cu/s², and how late it sees, s. */
  lines: {
    every: 90,
    /** The slowest that a bend makes it. */
    least: 110,
    /** Slows down so hard before a bend, cu/s². */
    brake: 60,
    cadet: { speed: 150, grip: 55, delay: 0.1 },
    pilot: { speed: 195, grip: 70, delay: 0.03 },
    ace: { speed: 260, grip: 62, delay: 0 },
    legend: { speed: 230, grip: 100, delay: 0 },
  },
};

type Section =
  | { kind: 'straight'; length: number; low: number; high: number }
  /** Degrees, to the right. */
  | { kind: 'bend'; radius: number; turn: number; low: number; high: number }
  /**
   * A round chamber, wider by `high` over the ledge. The way goes round the needle in its middle, `round` from it. With
   * no turn it has no way out.
   */
  | {
      kind: 'basin';
      radius: number;
      turn: number | null;
      high: number;
      needle: number;
      round: number;
    }
  | { kind: 'tunnel'; length: number; radius: number; y: number };

interface Stop {
  section: number;
  share: number;
  side: number;
  y: number;
  ring?: number;
}

/** What the picture needs of the canyon beyond its surfaces. */
export interface CanyonGround {
  /** The flight is seen so many times as fast as it happens. */
  lapse: number;
  rim: number;
  ledge: number;
  floor: number;
  /** From the canyon to the sun. */
  sun: Vec;
  /** What is open under the ledge, and over it. */
  low: Opening[];
  high: Opening[];
}

export interface CanyonMap extends momentum.FlightLeg {
  id: string;
  /** Goes up with any change to the track. */
  version: number;
  ground: CanyonGround;
  bounds: momentum.FlightBounds;
  surfaces: Surface[];
  /** Down the middle, for whoever wants to follow it. */
  middle: momentum.FlightPickup[];
}

const UP: Vec = [0, 1, 0];
const DOWN: Vec = [0, -1, 0];
const RIGHT_ANGLE = 90;
const rad = (degrees: number): number => (degrees * PI) / 180;
/** Ahead and to the right, for a way that has turned so far to the right from +z. */
const ahead = (turned: number): Vec => [sin(turned), 0, cos(turned)];
const rightOf = ([x, , z]: Vec): Vec => [z, 0, 0 - x];
const back = ([x, y, z]: Vec): Vec => [0 - x, 0 - y, 0 - z];

interface Spot {
  x: number;
  z: number;
  turned: number;
}
const move = ({ x, z, turned }: Spot, far: number, right = 0): Spot => {
  const a = ahead(turned);
  const r = rightOf(a);
  return { x: x + a[0] * far + r[0] * right, z: z + a[2] * far + r[2] * right, turned };
};

/** A section where it lies, and how to find a place in it. */
interface Laid {
  section: Section;
  start: Spot;
  length: number;
  /** At a share of its length, so far to the right of its middle. */
  at(share: number, side: number): Spot;
}

const goingRound = (
  middle: Spot,
  from: number,
  sweep: number,
  radiusAt: (share: number) => number,
): Laid['at'] => {
  const sign = sweep < 0 ? -1 : 1;
  return (share, side) => {
    const angle = from + sweep * share;
    const out = ahead(angle);
    const away = radiusAt(share) - sign * side;
    return {
      x: middle.x + out[0] * away,
      z: middle.z + out[2] * away,
      turned: angle + (sign * PI) / 2,
    };
  };
};

function layOut(sections: readonly Section[], head: Spot): Laid[] {
  const laid: Laid[] = [];
  let start = head;
  let last: { low: number } = { low: 0 };
  for (const section of sections) {
    if (section.kind === 'bend') {
      const { radius, turn } = section;
      const sign = turn < 0 ? -1 : 1;
      const middle = move(start, 0, sign * radius);
      const from = start.turned - (sign * PI) / 2;
      const at = goingRound(middle, from, rad(turn), () => radius);
      laid.push({ section, start, length: radius * rad(Math.abs(turn)), at });
      last = section;
      start = at(1, 0);
    } else if (section.kind === 'basin') {
      const { radius, turn, round } = section;
      const middle = move(start, chord(radius, last.low));
      const from = start.turned + PI;
      if (turn === null) {
        const own = start;
        laid.push({ section, start, length: radius, at: (s, side) => move(own, s * radius, side) });
        break;
      }
      // Round the side that turns the less.
      const sign = turn < 0 ? -1 : 1;
      const sweep = -sign * (PI - rad(Math.abs(turn)));
      // A curve with no corner in it: nearly straight, and nearest to the needle halfway.
      const bow = (1 / round - 1 / radius) / (1 - cos(sweep / 2));
      const near = (share: number) => 1 / (1 / round - bow + bow * cos(sweep * (share - 1 / 2)));
      const at = goingRound(middle, from, sweep, near);
      laid.push({ section, start, length: 2 * radius * sin(Math.abs(sweep) / 2), at });
      start = { ...middle, turned: start.turned + rad(turn) };
      start = move(start, chord(radius, nextLow(sections, section)));
    } else {
      const own = start;
      laid.push({
        section,
        start,
        length: section.length,
        at: (s, side) => move(own, s * section.length, side),
      });
      if (section.kind === 'straight') last = section;
      start = move(start, section.length);
    }
  }
  return laid;
}

const nextLow = (sections: readonly Section[], section: Section): number => {
  const next = sections[sections.indexOf(section) + 1];
  return next && 'low' in next ? next.low : 0;
};
/** How far from the middle of a circle an opening of this width in it is. */
const chord = (radius: number, width: number): number =>
  Math.sqrt(radius * radius - (width * width) / 4);

/** Everything solid, piece by piece. */
class Rock {
  readonly surfaces: Surface[] = [];
  readonly low: Opening[] = [];
  readonly high: Opening[] = [];

  /** An upright wall between two heights. It faces `normal`, and is `length` long across it. */
  wall(at: Spot, normal: Vec, length: number, from: number, to: number, bend?: number): Surface {
    const wall: Surface = {
      ...{ x: at.x, y: (from + to) / 2, z: at.z },
      ...{ normal, along: rightOf(normal) },
      ...{ length: length + TUNING.overlap, width: to - from + TUNING.overlap },
      ...(bend !== undefined && { bend }),
      look: 'rock',
    };
    this.surfaces.push(wall);
    return wall;
  }

  level(
    at: Spot,
    y: number,
    normal: Vec,
    length: number,
    width: number,
    openings?: Opening[],
  ): void {
    this.surfaces.push({
      ...{ x: at.x, y, z: at.z, normal, along: ahead(at.turned), length, width },
      ...(openings && { openings }),
      look: 'rock',
    });
  }

  /** Both sides of the way, on one storey. */
  sides(place: Laid, width: number, from: number, to: number, open: Opening[]): void {
    const { section, start, length } = place;
    if (section.kind === 'straight') {
      const middle = place.at(0.5, 0);
      const way = ahead(start.turned);
      for (const side of [1, -1]) {
        const out = rightOf(way).map((v) => 0 - side * v) as Vec;
        this.wall(place.at(0.5, (side * width) / 2), out, length, from, to);
      }
      open.push({ x: middle.x, y: to, z: middle.z, way, length: length + TUNING.overlap, width });
    } else if (section.kind === 'bend') {
      const { radius, turn } = section;
      const sign = turn < 0 ? -1 : 1;
      const angle = rad(Math.abs(turn));
      const axis = move(start, 0, sign * radius);
      const out = ahead(start.turned - (sign * PI) / 2 + rad(turn) / 2);
      const outer = radius + width / 2;
      const inner = radius - width / 2;
      const on = (away: number): Spot => ({
        ...axis,
        x: axis.x + out[0] * away,
        z: axis.z + out[2] * away,
      });
      this.wall(on(outer), back(out), outer * angle, from, to, -outer);
      this.wall(on(inner), out, inner * angle, from, to, inner);
      const long = length + TUNING.overlap;
      open.push({ x: axis.x, y: to, z: axis.z, way: out, length: long, width, bend: radius });
    }
  }

  /** The wall of a round chamber, with a gap where the canyon comes in and one where it goes on. */
  chamber(
    middle: Spot,
    radius: number,
    gaps: { way: number; width: number }[],
    from: number,
    to: number,
    open: Opening[],
  ): void {
    const half = (width: number) => atan2(width / 2, chord(radius, width));
    const all = gaps.map(({ way, width }) => ({ way, half: half(width) }));
    all.sort((a, b) => a.way - b.way);
    all.forEach((gap, i) => {
      const next = all[i + 1] ?? { ...all[0]!, way: all[0]!.way + 2 * PI };
      const start = gap.way + gap.half;
      const end = next.way - next.half;
      const out = ahead((start + end) / 2);
      const at = { ...middle, x: middle.x + out[0] * radius, z: middle.z + out[2] * radius };
      this.wall(at, back(out), radius * (end - start), from, to, -radius);
    });
    open.push(disc(middle, to, radius));
  }

  /** Where one width goes over into another there is a face on either side, turned toward the wider one. */
  step(at: Spot, before: number, after: number, from: number, to: number): void {
    if (before === after) return;
    const faces = after > before ? ahead(at.turned) : back(ahead(at.turned));
    const { tuck } = TUNING;
    const middle = (before + after) / 4 + tuck / 2;
    const long = Math.abs(after - before) / 2 + tuck;
    for (const side of [1, -1]) this.wall(move(at, 0, side * middle), faces, long, from, to);
  }
}

const disc = ({ x, z }: Spot, y: number, radius: number, way: Vec = [0, 0, 1]): Opening => ({
  ...{ x, y, z, way, width: radius, bend: radius / 2 },
  length: PI * radius + TUNING.overlap,
});

/** Past the last ring the sun stands low over the end of the canyon. */
const SUN_HEIGHT = 13;

function build(): { rock: Rock; laid: Laid[]; end: Spot } {
  const { rim, ledge, floor, sections, head, needleOver, overlap } = TUNING;
  const laid = layOut(sections, { x: 0, z: head.z, turned: 0 });
  const rock = new Rock();
  const end = laid.at(-1)!.start;
  /** The width on the side that the last section ended with, on both storeys. */
  let was: { low: number; high: number } | null = null;
  laid.forEach((place, i) => {
    const { section, start } = place;
    if (section.kind === 'tunnel') {
      bore(rock, section, start);
      return;
    }
    if (section.kind === 'basin') {
      const { radius, turn, high, needle } = section;
      const before = was!;
      const after = sections[i + 1] as { low: number; high: number } | undefined;
      const middle = move(start, chord(radius, before.low));
      const gaps = (storey: 'low' | 'high') => [
        { way: start.turned + PI, width: before[storey] },
        ...(turn !== null && after
          ? [{ way: start.turned + rad(turn), width: after[storey] }]
          : []),
      ];
      rock.chamber(middle, radius, gaps('low'), floor, ledge, rock.low);
      rock.chamber(middle, radius + high, gaps('high'), ledge, rim, rock.high);
      if (needle > 0) stand(rock, middle, needle, floor, rim + needleOver);
      was = turn === null ? null : after!;
      return;
    }
    const { low, high } = section;
    const next = sections[i + 1];
    const mouth = next?.kind === 'tunnel' ? next : null;
    const isAfter = sections[i - 1]?.kind === 'tunnel';
    if (!was) {
      // The head of the canyon, or where the tunnel comes out.
      const from = sections[i - 1];
      const shut = rock.wall(start, ahead(start.turned), high, floor, rim);
      if (isAfter && from?.kind === 'tunnel') pierce(shut, start, from);
    } else {
      rock.step(start, was.low, low, floor, ledge);
      rock.step(start, was.high, high, ledge, rim);
    }
    rock.sides(place, low, floor, ledge, rock.low);
    rock.sides(place, high, ledge, rim, rock.high);
    was = { low, high };
    if (mouth) {
      const stop = place.at(1, 0);
      pierce(rock.wall(stop, back(ahead(stop.turned)), high, floor, rim), stop, mouth);
      was = null;
    }
  });
  const spans = spanOf(laid);
  const wide = 2 * TUNING.room.plain;
  const at: Spot = {
    x: (spans.x[0] + spans.x[1]) / 2,
    z: (spans.z[0] + spans.z[1]) / 2,
    turned: 0,
  };
  const [long, broad] = [spans.z[1] - spans.z[0] + wide, spans.x[1] - spans.x[0] + wide];
  rock.level(at, floor, UP, long, broad);
  rock.level(at, ledge, UP, long, broad, rock.low);
  rock.level(at, rim, UP, long, broad, rock.high);
  for (const { section, at: far, thick, from, to } of TUNING.bridges) {
    const place = laid[section]!;
    const { length, high } = place.section as Extract<Section, { kind: 'straight' }>;
    const spot = place.at(far / length, 0);
    const way = ahead(spot.turned);
    const span: Spot = { ...spot, turned: spot.turned + rad(RIGHT_ANGLE) };
    rock.wall(move(spot, thick / 2), way, high, from, to);
    rock.wall(move(spot, -thick / 2), back(way), high, from, to);
    rock.level(span, to, UP, high, thick + overlap);
    if (from > floor) rock.level(span, from, DOWN, high, thick + overlap);
  }
  return { rock, laid, end };
}

/** The tunnel is one hollow sheet that goes all the way round. */
function bore(
  rock: Rock,
  { length, radius, y }: Extract<Section, { kind: 'tunnel' }>,
  start: Spot,
): void {
  const middle = move(start, length / 2);
  rock.surfaces.push({
    ...{ x: middle.x, y: y - radius, z: middle.z },
    ...{ normal: UP, along: rightOf(ahead(start.turned)) },
    ...{ length: 2 * PI * radius + TUNING.overlap, width: length + TUNING.overlap, bend: -radius },
    look: 'rock',
  });
}

function pierce(wall: Surface, at: Spot, { radius, y }: { radius: number; y: number }): void {
  wall.openings = [disc(at, y, radius, UP)];
}

/** An upright needle of rock with a flat top: two squares, one turned by half a right angle, cover the round of it. */
function stand(rock: Rock, middle: Spot, radius: number, from: number, to: number): void {
  const out = ahead(middle.turned);
  const at = { ...middle, x: middle.x + out[0] * radius, z: middle.z + out[2] * radius };
  rock.wall(at, out, 2 * PI * radius, from, to, radius);
  const side = radius * Math.SQRT2;
  for (const turn of [0, RIGHT_ANGLE / 2]) {
    rock.level({ ...middle, turned: middle.turned + rad(turn) }, to, UP, side, side);
  }
}

/** Hulls of a ship that came down in the canyon long ago. */
function wreckOf(place: Laid): Surface[] {
  const { walls, decks, trough } = TUNING.wreck;
  const long = place.length;
  const way = ahead(place.start.turned);
  const right = rightOf(way);
  const at = (from: number, length: number, side: number, y: number) => {
    const { x, z } = place.at((from + length / 2) / long, side);
    return { x, y, z };
  };
  const { from, length, apart, height, y } = walls;
  const pair = [1, -1].map(
    (side): Surface => ({
      ...at(from, length, (side * apart) / 2, y),
      ...{ normal: right.map((v) => 0 - side * v) as Vec, along: way, length, width: height },
    }),
  );
  const storeys = [UP, DOWN].map(
    (normal, i): Surface => ({
      ...at(decks.from, decks.length, 0, decks.y + i * decks.apart),
      ...{ normal, along: way, length: decks.length, width: decks.width },
    }),
  );
  return [
    ...pair,
    ...storeys,
    {
      ...at(trough.from, trough.length, 0, trough.y),
      ...{ normal: UP, along: right, length: PI * trough.radius, width: trough.length },
      bend: -trough.radius,
    },
  ];
}

const spanOf = (laid: readonly Laid[]) => {
  const all = laid.flatMap(({ at }) => [0, 0.5, 1].map((share) => at(share, 0)));
  const span = (side: 'x' | 'z'): [number, number] => {
    const own = all.map((p) => p[side]);
    return [Math.min(0, ...own), Math.max(...own)];
  };
  return { x: span('x'), z: span('z') };
};

const placeOf = (laid: readonly Laid[], { section, share, side, y }: Stop) => {
  const spot = laid[section]!.at(share, side);
  return { x: spot.x, y, z: spot.z, way: ahead(spot.turned) };
};

/** The way through all stops, a place every so many cu. */
function wayThrough(
  laid: readonly Laid[],
  every: number,
): (momentum.FlightPickup & { section: number })[] {
  const { way } = TUNING;
  const starts: number[] = [];
  let sum = 0;
  for (const { length } of laid) {
    starts.push(sum);
    sum += length;
  }
  const far = ({ section, share }: Stop) => starts[section]! + share * laid[section]!.length;
  const out: (momentum.FlightPickup & { section: number })[] = [];
  let next = 1;
  const last = far(way.at(-1)!);
  for (let s = far(way[0]!); s <= last; s += every) {
    while (next < way.length - 1 && far(way[next]!) < s) next += 1;
    const [a, b] = [way[next - 1]!, way[next]!];
    const f = Math.min(1, (s - far(a)) / (far(b) - far(a)));
    const ease = f * f * (3 - 2 * f);
    let section = laid.length - 1;
    while (starts[section]! > s) section -= 1;
    const stop = {
      section,
      share: (s - starts[section]!) / laid[section]!.length,
      side: a.side + (b.side - a.side) * ease,
      y: a.y + (b.y - a.y) * ease,
    };
    const { x, y, z } = placeOf(laid, stop);
    out.push({ x, y, z, section });
  }
  return out;
}

const ring = (laid: readonly Laid[], stop: Stop, isBonus = false): momentum.FlightGate => {
  const { x, y, z, way } = placeOf(laid, stop);
  return { x, y, z, radius: stop.ring!, normal: way, ...(isBonus && { isBonus }) };
};

const gateOf = (end: Spot) => {
  const { ahead: far, y, radius } = TUNING.gate;
  const { x, z } = move(end, far);
  return { x, y, z, radius, normal: ahead(end.turned), name: 'Sunrise' };
};

/**
 * Down into a canyon and through it: a wall to ride, a wreck to bounce about in, three bridges, a needle to go round,
 * and a tunnel or the way over the top. With `isFree` there are no rings and no clock. `weight` is how hard everything is
 * pulled down, cu/s².
 */
export function makeCanyon({ isFree = false, weight = TUNING.pull.usual } = {}): CanyonMap {
  const { rim, ledge, floor, pull, room, wisps, way, bonus, wreck, par } = TUNING;
  const { rock, laid, end } = build();
  const spans = spanOf(laid);
  const destination = gateOf(end);
  const middle = wayThrough(laid, TUNING.lines.every);
  const low = ahead(end.turned);
  const [level, high] = [cos(rad(SUN_HEIGHT)), sin(rad(SUN_HEIGHT))];
  const NOWHERE = 1e6;
  return {
    id: isFree ? 'canyonFree' : 'canyon',
    version: 2,
    seed: 5,
    length: destination.z,
    ground: {
      lapse: Math.sqrt(weight / pull.mars),
      ...{ rim, ledge, floor, low: rock.low, high: rock.high },
      sun: [low[0] * level, high, low[2] * level],
    },
    middle: middle.map(({ x, y, z }) => ({ x, y, z })),
    bounds: {
      x: [spans.x[0] - room.aside, spans.x[1] + room.aside],
      y: [floor - room.up, rim + room.up],
      z: [spans.z[0] - room.aside, spans.z[1] + room.aside],
    },
    ...(!isFree && { par, isSafe: true }),
    gates: isFree
      ? []
      : [
          ...way.filter((stop) => stop.ring).map((stop) => ring(laid, stop)),
          ...bonus.map((stop) => ring(laid, stop, true)),
        ],
    destination: isFree ? { ...destination, y: NOWHERE } : destination,
    rocks: [],
    wisps: isFree
      ? []
      : wayThrough(laid, wisps.every)
          .slice(1)
          .map(({ x, y, z }) => ({ x, y, z })),
    orbs: [],
    // The fog on the floor is only to be seen. The air of Mars is far too thin to hold a ship.
    mist: [],
    pulls: [
      {
        ...{ x: 0, y: -pull.depth, z: 0, pull: weight },
        ...{ near: 2 * pull.depth, fade: 3 * pull.depth, reach: 4 * pull.depth },
      },
    ],
    surfaces: [...rock.surfaces, ...wreckOf(laid[wreck.section]!)],
  };
}

const between = (a: momentum.FlightPickup, b: momentum.FlightPickup): Vec => [
  b.x - a.x,
  b.y - a.y,
  b.z - a.z,
];
const size = ([x, y, z]: Vec): number => Math.sqrt(x * x + y * y + z * z);

/** How fast a ship can take each place of a way: slower in a bend, and in time before it. */
function speedsOn(
  places: readonly momentum.FlightPickup[],
  { speed, grip }: { speed: number; grip: number },
): number[] {
  const { least, brake } = TUNING.lines;
  const speeds = places.map((place, i) => {
    const [before, after] = [places[i - 1], places[i + 1]];
    if (!before || !after) return speed;
    const [a, b] = [between(before, place), between(place, after)];
    const [long, further] = [size(a), size(b)];
    const turn = size(a.map((v, k) => b[k]! / further - v / long) as Vec);
    const radius = (long + further) / 2 / Math.max(turn, 1e-6);
    return Math.max(least, Math.min(speed, Math.sqrt(grip * radius)));
  });
  for (let i = speeds.length - 2; i >= 0; i--) {
    const next = speeds[i + 1]!;
    const far = size(between(places[i]!, places[i + 1]!));
    speeds[i] = Math.min(speeds[i]!, Math.sqrt(next * next + 2 * brake * far));
  }
  return speeds;
}

/** The ways of the ghosts: the middle of the rings, each at its own speed, and slower in the bends. */
export function canyonLines(): Record<'cadet' | 'pilot' | 'ace' | 'legend', momentum.Line> {
  const { every, cadet, pilot, ace, legend } = TUNING.lines;
  const { laid, end } = build();
  const { x, y, z } = gateOf(end);
  const places = [...wayThrough(laid, every).map(({ x, y, z }) => ({ x, y, z })), { x, y, z }];
  const line = ({ delay, ...who }: typeof ace): momentum.Line => {
    const speeds = speedsOn(places, who);
    return { delay, stops: places.map((place, i) => ({ ...place, speed: speeds[i]! })) };
  };
  return { cadet: line(cadet), pilot: line(pilot), ace: line(ace), legend: line(legend) };
}
