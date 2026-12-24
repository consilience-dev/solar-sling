import type { FlightData } from '@/ui/race';

/**
 * The crossing to the next star that the charge would give now, on the ship's own clock. The sums are the planner's of
 * 24 December, and match the table in RACE-build-items section 2. The module of the light-year crossing takes their
 * place once it is here.
 */
const TUNING = {
  /** Light-years to the next star. */
  distance: 4.2,
  /** The speed of light over the push of the main drive, s. */
  drive: 1 / 3,
  /** With the charge that opens the gate the drive ends so many levels short of the full burn. */
  levelsShort: 4,
  /** The charge that is tried on top, to see what more of it saves. */
  step: 1e-3,
};
const LIGHT_YEAR = 365.25 * 86400;

/** Seconds aboard for a crossing with so much charge, 1 being what opens the gate. */
export function crossingSeconds(charge: number, lightYears = TUNING.distance): number {
  const { drive, levelsShort } = TUNING;
  const distance = lightYears * LIGHT_YEAR;
  const full = Math.acosh(1 + distance / (2 * drive));
  const short = Math.max(0, levelsShort - Math.log2(charge));
  // Rapidity, of which each level is a doubling.
  const top = full - short * Math.LN2;
  if (!(top > 0)) return Number.POSITIVE_INFINITY;
  const burn = drive * (Math.cosh(top) - 1);
  return 2 * drive * top + (distance - 2 * burn) / Math.sinh(top);
}

/** What the display says of the crossing ahead: nothing before the gate is open. */
export function crossingAhead({
  charge,
  light,
}: Readonly<{ charge: number; light: number }>): NonNullable<FlightData['crossing']> {
  if (charge < 1) return { seconds: null, rate: null };
  const seconds = crossingSeconds(charge);
  const saves = (seconds - crossingSeconds(charge + TUNING.step)) / TUNING.step;
  return { seconds, rate: light > 0 ? saves * light : null };
}
