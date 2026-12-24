import { crossing } from '@/sim';

/**
 * The main drive that the clocks count with. The planner set its push on 24 December, 07:32 UTC: each 0.2 s of burn adds
 * 1 to the rapidity, and the gate opens 4.7 levels short of the full burn. The model still starts with older values.
 */
const DRIVE: crossing.Drive = { k: 0.2, mark: 4.7 };

/** With this charge a crossing is one full burn, and more is worth nothing. */
export const FULL_CHARGE = crossing.chargeFor(0, DRIVE.mark);

/** Distances that the two clocks are compared over, light-years. */
export const CROSSINGS = [4, 1000, 9000] as const;

/** Seconds that a crossing takes aboard, for the charge held at the gate. */
export const crossingSeconds = (charge: number, lightYears: number): number =>
  crossing.secondsAboard(lightYears, charge, DRIVE);
