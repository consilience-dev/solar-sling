import { crossing } from '@/sim';

/** With this charge a crossing is one full burn, and more is worth nothing. */
export const FULL_CHARGE = crossing.chargeFor(0);

/** Distances that the two clocks are compared over, light-years. */
export const CROSSINGS = [4.2, 1000, 9000] as const;

/** Seconds that a crossing takes aboard, for the charge held at the gate. */
export const crossingSeconds = (charge: number, lightYears: number): number =>
  crossing.secondsAboard(lightYears, charge);
