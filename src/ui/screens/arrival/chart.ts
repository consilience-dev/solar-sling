/** The navigator's chart of a system: where everything stands at the moment the saucer crosses the rim. */
import type { BodySpec, EntryLane, HazardSpec, OrbitSpec, SystemSpec } from '@/contracts';
import { C_SU, SHIP_RADIUS_SU } from '@/contracts';

/** The parts of a body the chart reads. A whole `BodySpec` fits. */
export type ChartBody = Pick<
  BodySpec,
  'kind' | 'name' | 'parent' | 'orbit' | 'radius' | 'anchor' | 'visual'
> &
  Partial<Pick<BodySpec, 'heat'>>;
/** The parts of a system the chart reads. A whole `SystemSpec` fits. */
export interface ChartSystem
  extends Pick<SystemSpec, 'name' | 'radius' | 'entryLanes' | 'exitBearings' | 'dock'> {
  bodies: readonly ChartBody[];
  /** Beams and flares are read. Without them the chart only knows the suns. */
  hazards?: readonly HazardSpec[];
}

interface Point {
  x: number;
  y: number;
}

/** What burns or swallows a ship. */
const SUNS: ReadonlySet<BodySpec['kind']> = new Set([
  'star',
  'brownDwarf',
  'whiteDwarf',
  'neutronStar',
  'blackHole',
]);

export const CHART = {
  /** Half the side of the square drawing, in drawing units. */
  half: 200,
  /** Top edge and height of the drawing. Above and below the rim there is only room for the arrows. */
  top: -190,
  height: 376,
  /** Radius the rim of the system is drawn at. */
  rim: 166,
} as const;

/** The navigator's stamp, in the free corner at the lower right. */
export const STAMP = { x: 158, y: 142, r: 33 } as const;

const TUNING = {
  /** Bodies are drawn larger than life, by this factor, so worlds are more than specks. */
  swell: 1.5,
  /** Smallest drawn radius per kind, so a moon is still a dot one can see. */
  minRadius: {
    star: 14,
    brownDwarf: 11,
    whiteDwarf: 8,
    neutronStar: 8,
    blackHole: 11,
    planet: 9,
    moon: 4,
    asteroid: 2,
    station: 7,
  } satisfies Record<BodySpec['kind'], number>,
  /** No body is drawn larger than this share of the rim, however swollen. */
  maxShare: 0.2,
  /** Names on the chart: how many, and how large a letter is guessed to be, in drawing units. */
  names: 5,
  letter: 7.4,
  lineHeight: 15,
  reach: { rays: 1.62, hole: 2.1, station: 1.6, rings: 1.85 },
  /** Gap between a world and its name. */
  nameGap: 4,
  /** Steps of Newton's method for an eccentric orbit. Six reach full precision below e = 0.95. */
  newtonSteps: 6,
  /** Distance between the points of a lane that are checked for suns, su. */
  lookStep: 4,
  /** The same for beams and flares, which are thin and fast. */
  rayStep: 1,
  /** How far a lane is drawn into the system, as a share of the rim radius. */
  laneReach: 0.5,
  /** Orbits narrower than this on paper are left out: they would be a blot round their parent. */
  minOrbit: 9,
  /** Star paint by surface temperature in kelvin, coolest first: [up to, face, lit side]. */
  starPaint: [
    [3800, '#e8485a', '#ff9a8f'],
    [5300, '#f6903c', '#ffc27a'],
    [7500, '#ffcf6b', '#fff0b8'],
    [Number.POSITIVE_INFINITY, '#a9e4f5', '#eafaff'],
  ] as const,
  paint: {
    brownDwarf: ['#9c2148', '#d0567a'],
    whiteDwarf: ['#eaf3ff', '#ffffff'],
    neutronStar: ['#6fe3f2', '#d6f9fb'],
    moon: ['#b9b2e4', '#e4defa'],
    asteroid: ['#8a7f9e', '#b9b0cc'],
    station: ['#ffcf6b', '#fff0b8'],
    planet: ['#3bb3a9', '#9be8d9'],
  },
};

/** One body as drawn: centre and radius in drawing units, y pointing down. */
export interface Placed {
  index: number;
  body: ChartBody;
  x: number;
  y: number;
  r: number;
  /** Face colour and the colour of its lit side. */
  paint: readonly [string, string];
}

/** The path a body runs on, as an ellipse in drawing units. `turn` is in degrees, as SVG turns. */
export interface OrbitLine {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  turn: number;
}

/** One way in: from the rim straight up into the system. */
export interface LaneLine {
  /** Index into `entryLanes`, which is what the game asks for. */
  index: number;
  label: EntryLane['label'];
  x: number;
  /** Where it crosses the rim, and where the drawn line ends. */
  y0: number;
  y1: number;
  /** Straight on, this way in runs into the star or its heat. */
  isRisky: boolean;
  /** Straight on, a beam or a flare meets the ship. */
  isSwept: boolean;
}

export interface Chart {
  bodies: Placed[];
  orbits: OrbitLine[];
  /** Left to right as drawn. */
  lanes: LaneLine[];
  /** Points on the rim where the ways out are, with the direction outward as a unit vector. */
  exits: Array<{ x: number; y: number; dx: number; dy: number }>;
}

/** A name written on the chart. `x` is the edge or the middle of the word, as `align` says. */
export interface NameTag {
  index: number;
  text: string;
  x: number;
  y: number;
  align: 'start' | 'end' | 'middle';
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

const wrapPi = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

/** Position on an orbit at t = 0, relative to the parent, in the system's own frame (y up). */
export function orbitStart(o: OrbitSpec): Point {
  if (o.e === 0) {
    const angle = o.argPeri + o.dir * o.meanAnomaly0;
    return { x: o.a * Math.cos(angle), y: o.a * Math.sin(angle) };
  }
  const m = wrapPi(o.meanAnomaly0);
  let ecc = m + o.e * Math.sin(m);
  for (let i = 0; i < TUNING.newtonSteps; i++) {
    ecc -= (ecc - o.e * Math.sin(ecc) - m) / (1 - o.e * Math.cos(ecc));
  }
  const shrink = 1 - o.e * Math.cos(ecc);
  const cosNu = (Math.cos(ecc) - o.e) / shrink;
  const sinNu = (Math.sqrt(1 - o.e * o.e) * Math.sin(ecc)) / shrink;
  const cosPeri = Math.cos(o.argPeri);
  const sinPeri = Math.sin(o.argPeri);
  const r = o.a * shrink;
  return {
    x: r * (cosPeri * cosNu - o.dir * sinPeri * sinNu),
    y: r * (sinPeri * cosNu + o.dir * cosPeri * sinNu),
  };
}

function paintOf(body: ChartBody): readonly [string, string] {
  const look = body.visual;
  if (look.type === 'planet') return [look.palette[1], look.palette[2]];
  if (body.kind === 'star' && look.type === 'star') {
    const row = TUNING.starPaint.find(([upTo]) => look.tempK < upTo) ?? TUNING.starPaint[0];
    return [row[1], row[2]];
  }
  if (body.kind === 'blackHole') return ['#1d1642', '#1d1642'];
  const paint = TUNING.paint[body.kind as keyof typeof TUNING.paint] ?? TUNING.paint.planet;
  return [paint[0]!, paint[1]!];
}

/** Position at time t, s, in the system's own frame. Parents come before children in a spec. */
function positionAt(bodies: readonly ChartBody[], index: number, t: number): Point {
  const { orbit, parent } = bodies[index]!;
  const origin = parent >= 0 ? positionAt(bodies, parent, t) : { x: 0, y: 0 };
  if (!orbit) return origin;
  const turned = orbit.meanAnomaly0 + (2 * Math.PI * t) / orbit.period;
  const { x, y } = orbitStart({ ...orbit, meanAnomaly0: turned });
  return { x: origin.x + x, y: origin.y + y };
}

/** True if a ship that flies straight on from this lane meets a sun, or comes near enough to burn. */
function meetsSun({ bodies, radius }: ChartSystem, offset: number, w: number): boolean {
  const start = -Math.sqrt(Math.max(0, radius * radius - offset * offset));
  const speed = C_SU * Math.tanh(w);
  return bodies.some((body, index) => {
    if (!SUNS.has(body.kind)) return false;
    const reach = Math.max(body.radius + SHIP_RADIUS_SU, body.heat?.radius ?? 0);
    for (let y = start; y < -start; y += TUNING.lookStep) {
      const at = positionAt(bodies, index, (y - start) / speed);
      if (Math.hypot(at.x - offset, at.y - y) < reach) return true;
    }
    return false;
  });
}

/** True if a ship that flies straight on from this lane is hit by a beam or by the front of a flare. */
function meetsRays(system: ChartSystem, offset: number, w: number): boolean {
  const { bodies, radius, hazards = [] } = system;
  const start = -Math.sqrt(Math.max(0, radius * radius - offset * offset));
  const speed = C_SU * Math.tanh(w);
  return hazards.some((h) => {
    if (h.kind !== 'beam' && h.kind !== 'flare') return false;
    const surface = bodies[h.body]?.radius ?? 0;
    for (let y = start; y < -start; y += TUNING.rayStep) {
      const t = (y - start) / speed;
      const at = positionAt(bodies, h.body, t);
      const d = Math.hypot(offset - at.x, y - at.y);
      const angle = Math.atan2(y - at.y, offset - at.x);
      if (h.kind === 'beam') {
        if (d < h.innerRadius || d > h.length) continue;
        const turn = (2 * Math.PI) / h.count;
        const off = angle - h.phase0 - h.angVel * t;
        if (Math.abs(off - turn * Math.round(off / turn)) <= h.halfWidth + SHIP_RADIUS_SU / d)
          return true;
        continue;
      }
      for (const e of h.events) {
        const front = surface + e.speed * (t - e.t0);
        if (t < e.t0 || front > e.range) continue;
        if (Math.abs(d - front) > e.thickness / 2 + SHIP_RADIUS_SU) continue;
        if (Math.abs(wrapPi(angle - e.angle)) <= e.halfWidth) return true;
      }
    }
    return false;
  });
}

/** The lane to offer first: the centre, unless something waits there and another one is clear. */
export function defaultLane({ lanes }: Pick<Chart, 'lanes'>): number {
  const danger = (l: LaneLine) => 2 * Number(l.isRisky) + Number(l.isSwept);
  const centre = lanes.find((l) => l.label === 'centre') ?? lanes[0];
  if (!centre) return 0;
  return lanes.reduce((best, l) => (danger(l) < danger(best) ? l : best), centre).index;
}

/** Lays a system out on the chart. Parents come before children in a spec, so one pass places them all.
 * `w` is the rapidity the ship arrives with. */
export function layOut(system: ChartSystem, w: number): Chart {
  const scale = CHART.rim / system.radius;
  const at: Point[] = [];
  const bodies: Placed[] = [];
  const orbits: OrbitLine[] = [];
  system.bodies.forEach((body, index) => {
    const parent = body.parent >= 0 ? at[body.parent] : undefined;
    const origin = parent ?? { x: 0, y: 0 };
    const rel = body.orbit ? orbitStart(body.orbit) : { x: 0, y: 0 };
    const here = { x: origin.x + rel.x, y: origin.y + rel.y };
    at.push(here);
    const r = Math.min(
      CHART.rim * TUNING.maxShare,
      Math.max(TUNING.minRadius[body.kind], body.radius * scale * TUNING.swell),
    );
    bodies.push({ index, body, x: here.x * scale, y: -here.y * scale, r, paint: paintOf(body) });
    const o = body.orbit;
    if (o && body.kind !== 'asteroid' && o.a * scale >= TUNING.minOrbit) {
      // The parent sits at one focus, so the centre of the ellipse is a·e behind the periapsis.
      orbits.push({
        cx: (origin.x - o.a * o.e * Math.cos(o.argPeri)) * scale,
        cy: -(origin.y - o.a * o.e * Math.sin(o.argPeri)) * scale,
        rx: o.a * scale,
        ry: o.a * Math.sqrt(1 - o.e * o.e) * scale,
        turn: (-o.argPeri * 180) / Math.PI,
      });
    }
  });
  const lanes = system.entryLanes
    .map((lane, index): LaneLine => {
      const x = lane.offset * scale;
      const y0 = Math.sqrt(Math.max(0, CHART.rim * CHART.rim - x * x));
      const y1 = y0 - CHART.rim * TUNING.laneReach;
      const isRisky = meetsSun(system, lane.offset, w);
      const isSwept = meetsRays(system, lane.offset, w);
      return { index, label: lane.label, x, y0, y1, isRisky, isSwept };
    })
    .sort((a, b) => a.x - b.x);
  const exits = system.exitBearings.map((bearing) => {
    const dx = Math.sin(bearing);
    const dy = -Math.cos(bearing);
    return { x: dx * CHART.rim, y: dy * CHART.rim, dx, dy };
  });
  return { bodies, orbits, lanes, exits };
}

/** How far rays and rings reach beyond the disc, as a multiple of its radius. */
function reachOf({ kind, visual }: ChartBody): number {
  if (kind === 'star') return TUNING.reach.rays;
  if (kind === 'blackHole') return TUNING.reach.hole;
  if (kind === 'station') return TUNING.reach.station;
  return visual.type === 'planet' && visual.rings ? TUNING.reach.rings : 1;
}

/**
 * Names for the worlds that matter: the dock first, then whatever the anchor can hold, largest first. A name goes
 * right, left, below or above its world, wherever it covers nothing. One that fits nowhere is left out.
 */
export function nameTags({ bodies, lanes }: Chart, { name, dock: goal }: ChartSystem): NameTag[] {
  const dock = goal?.body ?? null;
  const { letter, lineHeight, nameGap } = TUNING;
  const taken: Box[] = [
    ...bodies.map((b) => {
      const r = b.r * reachOf(b.body);
      return { x0: b.x - r, y0: b.y - r, x1: b.x + r, y1: b.y + r };
    }),
    ...lanes.map(({ x, y0, y1 }) => ({ x0: x - 5, y0: y1 - 8, x1: x + 5, y1: y0 })),
  ];
  const wanted = bodies
    .filter((b) => b.body.anchor || b.index === dock)
    .sort((a, b) => Number(b.index === dock) - Number(a.index === dock) || b.r - a.r);
  // The corner of the stamp.
  taken.push({
    x0: STAMP.x - STAMP.r,
    y0: STAMP.y - STAMP.r,
    x1: STAMP.x + STAMP.r,
    y1: STAMP.y + STAMP.r,
  });
  const tags: NameTag[] = [];
  for (const { index, body, x, y, ...drawn } of wanted) {
    if (tags.length === TUNING.names) break;
    const r = drawn.r * reachOf(body);
    // On its own chart "Halcyon b" is simply b.
    const text = body.name.startsWith(`${name} `) ? body.name.slice(name.length + 1) : body.name;
    const w = text.length * letter;
    const h = lineHeight / 2;
    const places: Array<[NameTag['align'], number, number]> = [
      ['start', x + r + nameGap, y],
      ['end', x - r - nameGap, y],
      ['middle', x, y + r + nameGap + h],
      ['middle', x, y - r - nameGap - h],
    ];
    for (const [align, tx, ty] of places) {
      const x0 = align === 'start' ? tx : align === 'end' ? tx - w : tx - w / 2;
      const box = { x0, y0: ty - h, x1: x0 + w, y1: ty + h };
      const isInside =
        Math.max(-box.x0, box.x1) < CHART.half &&
        box.y0 > CHART.top &&
        box.y1 < CHART.top + CHART.height;
      if (!isInside || taken.some((t) => overlaps(t, box))) continue;
      taken.push(box);
      tags.push({ index, text, x: tx, y: ty, align });
      break;
    }
  }
  return tags;
}
