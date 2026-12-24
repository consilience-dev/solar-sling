import { crossing } from '@/sim';
import type { FlightData } from '@/ui/race';

const TUNING = {
  /** Light-years to the next star. */
  distance: 4.2,
};

/** Seconds aboard for a crossing with so much charge, 1 being what opens the gate. */
export const crossingSeconds = (charge: number, lightYears = TUNING.distance): number =>
  crossing.secondsAboard(lightYears, charge);

/** The charge as a run keeps it, in hundredths, so that a flight and its ghost come to the same time. */
export const chargeAtGate = (charge: number): number => Math.max(1, Math.round(100 * charge) / 100);

/**
 * The time of a system: from its start to the arrival at the next star, as in the race. While the gate is shut the
 * crossing counts as with the least charge that opens it, so the sum does not jump as the gate opens.
 */
export const arrivalSeconds = (atGate: number, charge: number): number =>
  atGate + crossingSeconds(chargeAtGate(charge));

/** What the display says of the crossing ahead: nothing before the gate is open. */
export function crossingAhead(
  { charge, light }: Readonly<{ charge: number; light: number }>,
  lightYears = TUNING.distance,
): NonNullable<FlightData['crossing']> {
  if (charge < 1) return { seconds: null, rate: null };
  const saves = crossing.savedPerCharge(lightYears, charge);
  return { seconds: crossingSeconds(charge, lightYears), rate: light > 0 ? saves * light : null };
}
