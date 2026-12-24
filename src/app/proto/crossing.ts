import { crossing } from '@/sim';
import type { FlightData } from '@/ui/race';

const TUNING = {
  /** Light-years to the next star. */
  distance: 4.2,
};

/** Seconds aboard for a crossing with so much charge, 1 being what opens the gate. */
export const crossingSeconds = (charge: number, lightYears = TUNING.distance): number =>
  crossing.secondsAboard(lightYears, charge);

/** What the display says of the crossing ahead: nothing before the gate is open. */
export function crossingAhead(
  { charge, light }: Readonly<{ charge: number; light: number }>,
  lightYears = TUNING.distance,
): NonNullable<FlightData['crossing']> {
  if (charge < 1) return { seconds: null, rate: null };
  const saves = crossing.savedPerCharge(lightYears, charge);
  return { seconds: crossingSeconds(charge, lightYears), rate: light > 0 ? saves * light : null };
}
