/**
 * A crossing between two stars, on the ship's own clock: burn, coast, turn end for end, brake.
 *
 * The sums are in rapidity (the physicists' additive measure of speed) and in levels, which are rapidity divided
 * by ln 2. They never use a share of light speed: above level 12 it is too close to 1 for a number to hold.
 * Inside, a distance is in light-seconds, so that c is 1.
 */
import { asinh, clamp, cosh, exp, log, sinh, tanh } from '@/core/dmath';

export * from './approach';
export * from './cruise';

/** Starting values (planner). The crossing page has sliders for the first two. */
export const CROSSING_TUNING = {
  /** s: the speed of light divided by the main drive's push, here 1.5e9 m/s². Each k seconds of burn adds 1 rapidity. */
  k: 0.2,
  /** How many levels short of the full burn a crossing is with charge 1, which just opens the gate. */
  mark: 4.7,
  /**
   * s: how long the ship takes to turn end for end, in the middle of the crossing. Within 1.3 levels of the full
   * burn the coast is shorter than this, and the turn is shown a little into the burns on either side.
   */
  turn: 1,
};

export interface Drive {
  readonly k: number;
  readonly mark: number;
}

/** A crossing from rest to rest. It never changes, so it can be kept and shared. */
export interface Crossing {
  readonly lightYears: number;
  /** In units of the gate's mark. */
  readonly charge: number;
  readonly drive: Drive;
  /** Levels below the full burn. 0 has no coast. */
  readonly levelsShort: number;
  readonly topLevel: number;
  /** The top level of the full burn over this distance. */
  readonly fullLevel: number;
  /** s on the ship's clock: each of the two burns, the coast between them, and the whole. */
  readonly burn: number;
  readonly coast: number;
  readonly aboard: number;
  /** s of the galaxy's clock beyond the time light takes: about 2 k for every crossing. */
  readonly behindLight: number;
  readonly yearsOutside: number;
  /** Of those, the years in each of the two burns and in the coast. */
  readonly yearsPerBurn: number;
  readonly yearsCoasting: number;
}

export type CrossingPart = 'burn' | 'coast' | 'brake' | 'arrived';

export interface CrossingState {
  part: CrossingPart;
  /** 0 at rest. Each level doubles the shift of the light from ahead. */
  level: number;
  lightYearsDone: number;
  lightYearsLeft: number;
  /** Gone by in the galaxy since the start. */
  yearsOutside: number;
  /** s left on the ship's clock. */
  secondsLeft: number;
  /** 0 nose first, 1 tail first, and between them while the ship turns, at an even pace. */
  turned: number;
}

/** A year of 365.25 days, as in a light-year. */
export const SECONDS_PER_YEAR = 31_557_600;
const LN2 = Math.LN2;

/** 2 sinh²(x / 2), which is cosh x − 1 without losing its digits near 0. */
function coshLess1(x: number): number {
  const s = sinh(x / 2);
  return 2 * s * s;
}

/** Rapidity at the top of a full burn over `d` light-seconds: acosh(1 + d / 2k), exact for short hops too. */
const fullRapidity = (d: number, k: number): number => 2 * asinh(Math.sqrt(d / (4 * k)));

/** Levels short of the full burn, for a charge in units of the gate's mark. Infinite for an empty drive. */
export function levelsShort(charge: number, mark = CROSSING_TUNING.mark): number {
  return charge > 0 ? Math.max(0, mark - log(charge) / LN2) : Number.POSITIVE_INFINITY;
}

/** The charge that gives a crossing that many levels short of the full burn. */
export const chargeFor = (short: number, mark = CROSSING_TUNING.mark): number =>
  exp((mark - short) * LN2);

interface Sums {
  short: number;
  /** Top rapidity. 0 or less means that the ship never gets there. */
  top: number;
  /** Light-seconds covered in the coast. */
  coasted: number;
  coast: number;
  aboard: number;
}

function sums(lightYears: number, charge: number, { k, mark }: Drive): Sums {
  const d = lightYears * SECONDS_PER_YEAR;
  const short = levelsShort(charge, mark);
  const top = fullRapidity(d, k) - short * LN2;
  if (!(top > 0)) return { short, top: 0, coasted: d, coast: Infinity, aboard: Infinity };
  const coasted = short === 0 ? 0 : Math.max(0, d - 2 * k * coshLess1(top));
  const coast = coasted / sinh(top);
  return { short, top, coasted, coast, aboard: 2 * k * top + coast };
}

/** s aboard for the charge held now. Infinite when it is too little to get there. */
export const secondsAboard = (
  lightYears: number,
  charge: number,
  drive: Drive = CROSSING_TUNING,
): number => sums(lightYears, charge, drive).aboard;

/** s aboard that one more level, which is twice the charge, would save. */
export function savedByNextLevel(
  lightYears: number,
  charge: number,
  drive: Drive = CROSSING_TUNING,
): number {
  const now = secondsAboard(lightYears, charge, drive);
  return now === Infinity ? Infinity : now - secondsAboard(lightYears, 2 * charge, drive);
}

/**
 * s aboard saved per unit of charge, at the charge held now. Times the charge gained in a second of flying it is
 * the rate of the arrival line: above 1, charging pays on the ship's clock.
 */
export function savedPerCharge(
  lightYears: number,
  charge: number,
  drive: Drive = CROSSING_TUNING,
): number {
  const { top, coast } = sums(lightYears, charge, drive);
  return coast === Infinity ? Infinity : coast / tanh(top) / charge;
}

export function planCrossing(
  lightYears: number,
  charge: number,
  { k, mark }: Drive = CROSSING_TUNING,
): Crossing {
  if (!(lightYears > 0 && lightYears < Infinity && k > 0)) {
    throw new RangeError('A crossing needs a distance and a drive');
  }
  const { short, top, coasted, coast, aboard } = sums(lightYears, charge, { k, mark });
  if (aboard === Infinity) throw new RangeError('Too little charge to get there');
  // Both terms are what is left of (time − distance) once the large equal parts are taken away by hand.
  const burnsBehind = 2 * k * (1 - exp(-top));
  const coastBehind = (coasted * 2) / (exp(2 * top) - 1);
  return {
    lightYears,
    charge,
    drive: { k, mark },
    levelsShort: short,
    topLevel: top / LN2,
    fullLevel: fullRapidity(lightYears * SECONDS_PER_YEAR, k) / LN2,
    burn: k * top,
    coast,
    aboard,
    behindLight: burnsBehind + coastBehind,
    yearsOutside: lightYears + (burnsBehind + coastBehind) / SECONDS_PER_YEAR,
    yearsPerBurn: (k * sinh(top)) / SECONDS_PER_YEAR,
    yearsCoasting: (coasted + coastBehind) / SECONDS_PER_YEAR,
  };
}

export const newCrossingState = (): CrossingState => ({
  part: 'burn',
  level: 0,
  lightYearsDone: 0,
  lightYearsLeft: 0,
  yearsOutside: 0,
  secondsLeft: 0,
  turned: 0,
});

/** The crossing `t` seconds after its start on the ship's clock, for any `t` in any order. Writes into `out`. */
export function crossingAt(c: Crossing, t: number, out = newCrossingState()): CrossingState {
  const { k } = c.drive;
  const now = clamp(t, 0, c.aboard);
  const left = c.aboard - now;
  const top = c.topLevel * LN2;
  const intoCoast = now - c.burn;
  out.secondsLeft = left;

  if (now >= c.aboard) out.part = 'arrived';
  else if (intoCoast < 0) out.part = 'burn';
  else out.part = intoCoast < c.coast ? 'coast' : 'brake';

  if (out.part === 'burn') {
    out.level = now / k / LN2;
    out.lightYearsDone = (k * coshLess1(now / k)) / SECONDS_PER_YEAR;
    out.lightYearsLeft = c.lightYears - out.lightYearsDone;
    out.yearsOutside = (k * sinh(now / k)) / SECONDS_PER_YEAR;
  } else if (out.part === 'coast') {
    out.level = c.topLevel;
    const burnt = k * coshLess1(top);
    out.lightYearsDone = (burnt + sinh(top) * intoCoast) / SECONDS_PER_YEAR;
    out.lightYearsLeft = (burnt + sinh(top) * (c.coast - intoCoast)) / SECONDS_PER_YEAR;
    out.yearsOutside = (k * sinh(top) + cosh(top) * intoCoast) / SECONDS_PER_YEAR;
  } else {
    // Counted back from the arrival, so that the last metres are as exact as the first.
    out.level = left / k / LN2;
    out.lightYearsLeft = (k * coshLess1(left / k)) / SECONDS_PER_YEAR;
    out.lightYearsDone = c.lightYears - out.lightYearsLeft;
    out.yearsOutside = c.yearsOutside - (k * sinh(left / k)) / SECONDS_PER_YEAR;
  }

  out.turned = clamp((now - c.aboard / 2) / CROSSING_TUNING.turn + 0.5, 0, 1);
  return out;
}
