import { acos, clamp, PI } from '@/core/dmath';
import { flight, map, momentum } from '@/sim';
import { LONGEST, passOf, ROUND, startAt } from './fly';
import { dot, length, minus, unit, type Vec } from './maths';
import { above, fromStar, type Mark, type Place, type Star } from './track';

const TUNING = {
  /** The light counts as strong from this share of the strongest on the run. */
  strong: 0.5,
  /** The four-second rule looks at a flight every so many steps. */
  look: 6,
  /** The nose turns when it does so by more than this, degrees a second. Less is a hand that only holds its course. */
  turns: 10,
  /** The ship charges when it gains more than this a second. Less is the faint light that reaches everywhere. */
  charges: 0.05,
  /** Nearer than this to the surface of a rock, a star, the gate or the ground is near something, cu. */
  near: 300,
  /** The pass is over farther from the star's middle than so many times where its light is as the map says. */
  passed: 1.35,
};

/** What somebody who watches a flight sees of its dull and its clumsy parts. */
export interface Watched {
  quiet: Quiet;
  /** The star that the pass was at: the last whose bright light it entered, or else the last that it turned round. */
  star: string;
  /** After it left that star's bright light for good: how long it burned at a stretch with the nose off the way, and how far off, degrees. */
  aside: { seconds: number; most: number };
  /** The seconds from the arrival to where it leaves that light for good, or to its point nearest to that star if it passes wider. */
  dive: number;
  /** The longest time that the hands did nothing after the ship had light enough to open the gate, even deep in the light, s. */
  idle: number;
  /** What the hands do while the light is at least half as strong as the strongest that the ship meets, s: an engine that does not brake, a brake, a sling with neither, or nothing. */
  inLight: { engine: number; brake: number; sling: number; coast: number };
}

/** The longest stretch of a flight in which the pilot has nothing to do. */
export interface Quiet {
  /** Seconds into the flight. */
  from: number;
  to: number;
  /** Where it begins and ends, cu from the star's surface. */
  heights: [number, number];
  /** Whether it lies before the ship is nearest to the star that the pass was at. */
  isBefore: boolean;
}

/**
 * Flies once more, and finds the longest time without a turn, a sling, a brake, light, or anything near, and the
 * longest burn with the nose more than so many degrees off the way that the ship flies.
 */
export function watch(
  place: Place,
  pilot: momentum.Pilot,
  degrees = 30,
  mark: Mark | null = null,
): Watched {
  const s = startAt(place, mark);
  const dt = flight.STEP_SECONDS;
  const { stars } = place;
  /** From the surface of the nearest star. */
  const height = (): number => Math.min(...stars.map((star) => above(star, s)));
  const afters = stars.map((star) => afterStar(star, s));
  let best: Omit<Quiet, 'isBefore'> = { from: 0, to: 0, heights: [height(), height()] };
  let since = { at: 0, height: height() };
  let nose: Vec = [...s.nose];
  let { charge } = s;
  let isBusy = false;
  let isBurning = false;
  let idle = 0;
  const inLight = { engine: 0, brake: 0, sling: 0, coast: 0 };
  const light: { rate: number; hands: keyof typeof inLight }[] = [];
  let still = 0;
  for (let i = 1; s.outcome === null && s.seconds < LONGEST; i++) {
    const before = s.charge;
    momentum.stepFlight(s, pilot(s), dt);
    const against = s.push[0] * s.vx + s.push[1] * s.vy + s.push[2] * s.vz;
    const isBraking = s.stall > 0 || s.reverse > 0 || (s.thrusting && against < 0);
    if (s.sling || isBraking) isBusy = true;
    const hands = isBraking ? 'brake' : s.thrusting ? 'engine' : s.sling ? 'sling' : 'coast';
    light.push({ rate: s.charge - before, hands });
    if (s.thrusting) isBurning = true;
    if (i % TUNING.look !== 0) continue;
    const seconds = TUNING.look * dt;
    const turned = (acos(clamp(dot(nose, s.nose), -1, 1)) * 180) / PI;
    if (turned > TUNING.turns * seconds) isBusy = true;
    // Once the gate is open, to sit in the light is no work for the hands.
    still = isBusy || s.charge < 1 ? 0 : still + seconds;
    idle = Math.max(idle, still);
    if (s.charge - charge > TUNING.charges * seconds) isBusy = true;
    const now = height();
    const lean = (acos(clamp(dot(s.nose, unit([s.vx, s.vy, s.vz])), -1, 1)) * 180) / PI;
    for (const after of afters) after.look(s, { seconds, lean, degrees, isBurning });
    if (isBusy || isNear(place, s)) since = { at: s.seconds, height: now };
    else if (s.seconds - since.at > best.to - best.from)
      best = { from: since.at, to: s.seconds, heights: [since.height, now] };
    nose = [...s.nose];
    charge = s.charge;
    isBusy = false;
    isBurning = false;
  }
  const strongest = light.reduce((most, { rate }) => Math.max(most, rate), 0);
  for (const { rate, hands } of light)
    if (rate > 0 && rate >= strongest * TUNING.strong) inLight[hands] += dt;
  const last = lastOf(afters);
  return {
    star: last.star.name,
    quiet: { ...best, isBefore: best.to <= last.pass.when() },
    aside: last.aside,
    dive: Math.max(last.lit, last.pass.when()),
    idle,
    inLight,
  };
}

/** Watches how a ship flies on once it is past one star. */
interface After {
  star: Star;
  pass: ReturnType<typeof passOf>;
  /** When it last came into the bright light, s, or null if it never did, and when it was last there. */
  entered: number | null;
  lit: number;
  aside: Watched['aside'];
  look: (
    s: momentum.Flight,
    now: { seconds: number; lean: number; degrees: number; isBurning: boolean },
  ) => void;
}

export function afterStar(star: Star, begin: momentum.Flight): After {
  const pass = passOf(star, begin);
  let isIn = false;
  let off = 0;
  const after: After = {
    star,
    pass,
    entered: null,
    lit: 0,
    aside: { seconds: 0, most: 0 },
    look: (s, { seconds, lean, degrees, isBurning }) => {
      pass.look(s, length([s.vx, s.vy, s.vz]));
      const far = length(fromStar(star, s));
      const wasIn = isIn;
      isIn = far <= star.bright;
      if (isIn && !wasIn) after.entered = s.seconds;
      if (isIn) after.lit = s.seconds;
      // A nose that wanders while the ship coasts does no harm: what counts is a burn to the side.
      if (lean <= degrees) off = 0;
      else if (isBurning) off += seconds;
      // Until it is past the star and clear of it, it may turn as it likes. A wide pass is never in that light.
      if (pass.when() === s.seconds || far <= TUNING.passed * star.bright) {
        after.aside = { seconds: 0, most: 0 };
        off = 0;
      } else
        after.aside = {
          seconds: Math.max(after.aside.seconds, off),
          most: isBurning ? Math.max(after.aside.most, lean) : after.aside.most,
        };
    },
  };
  return after;
}

/**
 * The star that a flight's pass is at (FB4, Z18). A brake on the way to a star is braking, however close past another one
 * the ship has come. Where it entered no bright light and turned round nothing, it is the star that it came nearest to.
 */
export function lastOf(afters: readonly After[]): After {
  const latest = (some: After[], when: (a: After) => number): After | undefined =>
    [...some].sort((a, b) => when(b) - when(a))[0];
  return (
    latest(
      afters.filter((a) => a.entered !== null),
      (a) => a.entered!,
    ) ??
    latest(
      afters.filter((a) => a.pass.turn() >= ROUND),
      (a) => a.pass.when(),
    ) ??
    latest([...afters], (a) => -a.pass.tell().height)!
  );
}

function isNear({ track }: Place, s: momentum.Flight): boolean {
  const at: Vec = [s.x, s.y, s.z];
  const { destination: gate, rocks, surfaces = [] } = track;
  if (length(minus([gate.x, gate.y, gate.z], at)) < TUNING.near + gate.radius) return true;
  for (const rock of rocks) {
    const away = length(minus(map.rockAt(rock, s.t, [0, 0, 0]), at));
    if (away < TUNING.near + rock.radius) return true;
  }
  return surfaces.some(({ x, y, z, normal, along, length: long, width }) => {
    const to = minus(at, [x, y, z]);
    const over = dot(to, unit(normal));
    const ahead = dot(to, unit(along));
    const aside = Math.sqrt(Math.max(0, dot(to, to) - over * over - ahead * ahead));
    const past = [over, Math.max(0, Math.abs(ahead) - long / 2), Math.max(0, aside - width / 2)];
    return length(past as Vec) < TUNING.near;
  });
}
