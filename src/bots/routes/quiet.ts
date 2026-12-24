import { acos, clamp, PI } from '@/core/dmath';
import { flight, map, momentum } from '@/sim';
import { LONGEST } from './fly';
import { dot, length, minus, unit, type Vec } from './maths';
import { ENTRY_W, fromStar, type Place } from './track';

const TUNING = {
  /** The four-second rule looks at a flight every so many steps. */
  look: 6,
  /** The nose turns when it does so by more than this, degrees a second. Less is a hand that only holds its course. */
  turns: 10,
  /** The ship charges when it gains more than this a second. Less is the faint light that reaches everywhere. */
  charges: 0.05,
  /** Nearer than this to the surface of a rock, a star, the gate or the ground is near something, cu. */
  near: 300,
};

/** The longest stretch of a flight in which the pilot has nothing to do. */
export interface Quiet {
  /** Seconds into the flight. */
  from: number;
  to: number;
  /** Where it begins and ends, cu from the star's surface. */
  heights: [number, number];
  /** Whether it lies before the ship is nearest to the star. */
  isBefore: boolean;
}

/** Flies once more, and finds the longest time without a turn, a sling, a brake, light, or anything near. */
export function quietest(place: Place, pilot: momentum.Pilot): Quiet {
  const s = momentum.createFlight(place.track, ENTRY_W, { ...place.ship });
  const dt = flight.STEP_SECONDS;
  const above = (): number => length(fromStar(place, s)) - place.star.radius;
  let best: Omit<Quiet, 'isBefore'> = { from: 0, to: 0, heights: [above(), above()] };
  let since = { at: 0, height: above() };
  let nose: Vec = [...s.nose];
  let { charge } = s;
  let isBusy = false;
  let nearest = { at: 0, height: above() };
  for (let i = 1; s.outcome === null && s.seconds < LONGEST; i++) {
    momentum.stepFlight(s, pilot(s), dt);
    const against = s.push[0] * s.vx + s.push[1] * s.vy + s.push[2] * s.vz;
    if (s.sling || s.stall > 0 || s.reverse > 0 || (s.thrusting && against < 0)) isBusy = true;
    if (i % TUNING.look !== 0) continue;
    const seconds = TUNING.look * dt;
    const turned = (acos(clamp(dot(nose, s.nose), -1, 1)) * 180) / PI;
    if (turned > TUNING.turns * seconds || s.charge - charge > TUNING.charges * seconds)
      isBusy = true;
    const height = above();
    if (height < nearest.height) nearest = { at: s.seconds, height };
    if (isBusy || isNear(place, s)) since = { at: s.seconds, height };
    else if (s.seconds - since.at > best.to - best.from)
      best = { from: since.at, to: s.seconds, heights: [since.height, height] };
    nose = [...s.nose];
    charge = s.charge;
    isBusy = false;
  }
  return { ...best, isBefore: best.to <= nearest.at };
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
