import { crossing } from '@/sim';
import type { FlightData } from '@/ui/race';

const TUNING = {
  /**
   * Light-years to the next star, for each unit of charge that the gate asks for. A gate asks for a sixteenth of the full burn
   * over the crossing behind it, and that burn grows as the distance does.
   */
  distance: 4.2,
};

/** How far the next star is behind a gate that asks for so much charge, light-years. */
export const lightYearsFor = (asks: number): number => TUNING.distance * asks;

/** Seconds aboard for a crossing with so many times the charge that the gate asks for. */
export const crossingSeconds = (charge: number, lightYears = TUNING.distance): number =>
  crossing.secondsAboard(lightYears, charge);

/** The charge as a run keeps it, in hundredths, so that a flight and its ghost come to the same time. */
export const chargeAtGate = (charge: number, asks = 1): number =>
  Math.max(1, Math.round(100 * charge) / 100 / asks);

/**
 * The time of a system: from its start to the arrival at the next star, as in the race. While the gate is shut the
 * crossing counts as with the charge that it asks for, so the sum does not jump as the gate opens.
 */
export const arrivalSeconds = (atGate: number, charge: number, asks = 1): number =>
  atGate + crossingSeconds(chargeAtGate(charge, asks), lightYearsFor(asks));

/** What the display says of the crossing ahead: nothing before the gate is open. The charge and light are shares of its mark. */
export function crossingAhead(
  { charge, light }: Readonly<{ charge: number; light: number }>,
  lightYears = TUNING.distance,
): NonNullable<FlightData['crossing']> {
  if (charge < 1) return { seconds: null, rate: null };
  const saves = crossing.savedPerCharge(lightYears, charge);
  return { seconds: crossingSeconds(charge, lightYears), rate: light > 0 ? saves * light : null };
}
