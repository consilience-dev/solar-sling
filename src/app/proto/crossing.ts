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
  /** Less charge than this says nothing yet: the crossing would take minutes. */
  least: 0.1,
  /** The change since the ship came into the light stays so long after it has left it, s. */
  stay: 2.5,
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

/** What the display says of the crossing ahead, from frame to frame. */
export class CrossingAhead {
  /** Seconds of the crossing as the ship came into the light. */
  private before: number | null = null;
  private last: number | null = null;
  private darkFor = Number.POSITIVE_INFINITY;

  update(
    { charge, light }: Readonly<{ charge: number; light: number }>,
    dt: number,
  ): NonNullable<FlightData['crossing']> {
    const seconds = charge < TUNING.least ? null : crossingSeconds(charge);
    if (light > 0) {
      if (this.darkFor > TUNING.stay) this.before = this.last;
      this.darkFor = 0;
    } else this.darkFor += dt;
    this.last = seconds;
    // Coming into the light with next to no charge there is nothing yet to compare with.
    this.before ??= seconds;
    const isShown = this.darkFor <= TUNING.stay && seconds !== null && this.before !== null;
    const step = 1e-3;
    const saves = seconds === null ? 0 : (seconds - crossingSeconds(charge + step)) / step;
    return {
      seconds,
      change: isShown ? seconds - this.before! : 0,
      rate: light > 0 && seconds !== null ? saves * light : null,
    };
  }
}
