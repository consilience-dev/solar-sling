import { asin, atan2, cos, exp, PI, sin, smoothstep } from '@/core/dmath';
import { directionAt, type Vec } from './catalogue';
import { type Grounds, levelAt, look, unitOf, type Voyage } from './flight';

/**
 * The computer's way down from orbit: one curve without a stop. The height falls by the same share in every second, so
 * the ground comes nearer evenly on the screen, whether it is 400 km away or 100 m. Near the ground it follows the land.
 */
export interface Route {
  /** Where the flight is low for the first time, degrees east and north, and the places it passes after that. */
  low: readonly [longitude: number, latitude: number];
  then: readonly (readonly [longitude: number, latitude: number])[];
  /** The way it comes from, degrees round from north. */
  from: number;
  /** Height at the start and over the ground at the end, m. */
  high: number;
  end: number;
  /** How high it still is over `low`, m. */
  arrive: number;
}

const TUNING = {
  /** Share of the height that is lost each second, high up and between the clouds, and between which heights that is, m. */
  falls: { high: 0.092, clouds: 0.062, between: [1500, 3500, 14_000, 40_000] as const },
  /** Speed along the ground for each m of height, 1/s, and what is added to it, m/s. */
  speed: { by: 0.29, least: 190 },
  /** How soon the height over the land is what it should be, 1/s, and the most it climbs or sinks to be so, by its speed. */
  follow: { rate: 1.3, most: 0.6, soon: 2.6 },
  /** The land ahead is asked at these times from now, s. */
  ahead: [0, 0.8, 1.7, 2.8, 4.2, 6] as const,
  /** Turning: rad/s for each rad off the way, and at most. */
  turn: { rate: 0.5, most: 0.16 },
  /** A place has been passed within so many seconds of flight. */
  passed: 5,
  nose: 2.2,
  /** No lower than this share of the last height. */
  least: 0.4,
};
const RAD = PI / 180;

export interface Glide {
  route: Route;
  /** The height over the land that the ship should have now, m. */
  aim: number;
  /** Which of the places comes next: 0 for `low`. */
  next: number;
  /** Seconds since the start, and if the last place is behind the ship. */
  time: number;
  isDone: boolean;
}

const dot = (a: Readonly<Vec>, b: Readonly<Vec>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const fallAt = (height: number): number => {
  const { high, clouds, between } = TUNING.falls;
  const slow =
    smoothstep(between[0], between[1], height) * (1 - smoothstep(between[2], between[3], height));
  return high + (clouds - high) * slow;
};

/** How far along the ground it is from the start to `low`, m. */
export function lengthOfGlide(route: Route, radius: number): number {
  const { by, least } = TUNING.speed;
  let far = 0;
  for (let h = route.high; h > route.arrive; ) {
    const dt = 0.05;
    far += ((by * h + least) * dt * radius) / (radius + h);
    h -= (h - route.end) * fallAt(h) * dt;
  }
  return far;
}

/** Where the way down begins, and which way it goes there. */
export function startOf(route: Route, radius: number): { place: Vec; toward: Vec } {
  const low = directionAt(...route.low);
  const north = levelAt(low, [0, 1, 0]);
  const east: Vec = [
    north[1] * low[2] - north[2] * low[1],
    north[2] * low[0] - north[0] * low[2],
    north[0] * low[1] - north[1] * low[0],
  ];
  const [c, s] = [cos(route.from * RAD), sin(route.from * RAD)];
  const back = [0, 1, 2].map((i) => north[i]! * c + east[i]! * s) as Vec;
  const turn = lengthOfGlide(route, radius) / radius;
  const place = [0, 1, 2].map((i) => low[i]! * cos(turn) + back[i]! * sin(turn)) as Vec;
  return { place: unitOf(place), toward: levelAt(place, low) };
}

export const beginGlide = (route: Route): Glide => ({
  ...{ route, aim: route.high, next: 0, time: 0, isDone: false },
});

/** One step of it, in place of `stepVoyage`. */
export function stepGlide(s: Voyage, glide: Glide, grounds: Grounds, dt: number): void {
  const { route } = glide;
  look(s, grounds);
  const { near } = s;
  const up = unitOf([s.at[0] - near.at[0], s.at[1] - near.at[1], s.at[2] - near.at[2]]);
  glide.aim += (route.end - glide.aim) * (1 - exp(-fallAt(glide.aim) * dt));
  glide.time += dt;
  const speed = TUNING.speed.by * glide.aim + TUNING.speed.least;

  // The way along the ground: it turns toward the next place no faster than a ship can lie into it.
  const way = levelAt(up, s.v);
  const spots = [route.low, ...route.then];
  while (glide.next < spots.length) {
    const goal = directionAt(...spots[glide.next]!);
    const off: Vec = [goal[0] - up[0], goal[1] - up[1], goal[2] - up[2]];
    if (Math.sqrt(dot(off, off)) * near.radius > speed * TUNING.passed) break;
    glide.next++;
  }
  glide.isDone = glide.next >= spots.length;
  const goal = glide.isDone ? null : levelAt(up, directionAt(...spots[glide.next]!));
  const right: Vec = [
    way[1] * up[2] - way[2] * up[1],
    way[2] * up[0] - way[0] * up[2],
    way[0] * up[1] - way[1] * up[0],
  ];
  const { rate, most } = TUNING.turn;
  const aside = goal ? dot(goal, right) : 0;
  const swing = Math.max(-most, Math.min(most, aside * rate)) * dt;
  for (let i = 0; i < 3; i++) way[i] = way[i]! + right[i]! * swing;
  unitOf(way);

  // The highest land that is soon below, seen as roughly as it is far.
  let land = Number.NEGATIVE_INFINITY;
  const ground = grounds(near.id);
  const over = Math.max(0, s.height + s.ground);
  if (ground && over < 60_000)
    for (const t of TUNING.ahead) {
      const p = unitOf([0, 1, 2].map((i) => up[i]! + (way[i]! * speed * t) / near.radius) as Vec);
      const cell = 60 + speed * t * 0.12;
      land = Math.max(land, ground.height(p[0], p[1], p[2], cell));
    }
  else land = 0;
  const { follow } = TUNING;
  const lack = land + glide.aim - over;
  const falls = (glide.aim - route.end) * fallAt(glide.aim);
  const rise = Math.max(-follow.most, Math.min(follow.most, (lack * follow.rate - falls) / speed));
  const now = dot(s.v, up) / Math.max(1, speed);
  const climb = now + (rise - now) * (1 - exp(-follow.soon * dt));
  for (let i = 0; i < 3; i++) s.v[i] = way[i]! * speed + up[i]! * climb * speed;

  // The nose goes with the flight, and the roof stays up.
  const share = 1 - exp(-TUNING.nose * dt);
  const goalNose = unitOf([0, 1, 2].map((i) => way[i]! + up[i]! * climb * 0.8) as Vec);
  for (let i = 0; i < 3; i++) s.nose[i] = s.nose[i]! + (goalNose[i]! - s.nose[i]!) * share;
  unitOf(s.nose);
  s.up = levelAt(s.nose, up);
  for (let i = 0; i < 3; i++) s.at[i] = s.at[i]! + s.v[i]! * dt;
  // Whatever the land does, the ship stays off it.
  const least = TUNING.least * route.end;
  if (s.height < least && ground) {
    const lift = (least - s.height) * (1 - exp(-6 * dt));
    for (let i = 0; i < 3; i++) s.at[i] = s.at[i]! + up[i]! * lift;
  }
  s.gearHeight = s.room;
  s.seconds += dt;
  s.outside += dt;
  s.drive = 0.35;
  s.landed = false;
}

/** Degrees east and north of a unit direction. */
export const placeOf = (d: Readonly<Vec>): [longitude: number, latitude: number] => [
  atan2(d[0], d[2]) / RAD,
  asin(d[1]) / RAD,
];
