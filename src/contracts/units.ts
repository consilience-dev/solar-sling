/**
 * Fundamental constants shared by every module. Tunable gameplay numbers live in BalanceConfig.
 * Conventions used everywhere:
 *  - c = 1. Velocities are "beta" (fractions of light speed). Rapidity w: beta = tanh(w), gamma = cosh(w).
 *  - Proper velocity p = sinh(w) * direction. The ship's speed state is stored as p so it can never exceed c.
 *  - Transit (2D) frame: the star system's rest frame, origin at the barycentre, +y = coreward (toward Sgr A*),
 *    +x = galactic "east" on the map. Distances in system units (su). Angles in radians, counter-clockwise from +x.
 *  - Bearing: direction of travel measured from +y, positive toward +x. bearing 0 = straight coreward.
 *    Unit vector for a bearing b is (sin b, cos b).
 *  - Cruise (3D) frame: +z = coreward, +x = the same east as Transit +x, +y = galactic north. Distances in cruise units (cu).
 *    A Transit exit bearing b maps to the Cruise heading (sin b, 0, cos b).
 */
export const TICK_HZ = 120;
export const DT = 1 / TICK_HZ;

/** Transit: how many system units light travels per second of system time (on-screen speed of light). */
export const C_SU = 60;
/** Cruise: forward distance in cruise units covered per second at beta = 1 (time-lapsed; see 04-cruise-spec). */
export const C_CU = 150;
/** Ship collision radius in Transit, su. */
export const SHIP_RADIUS_SU = 1.0;
/** Ship collision radius in Cruise, cu. */
export const SHIP_RADIUS_CU = 2.0;

export const LY_PER_PC = 3.26156;
/** Distance from the start region to Sgr A* (the Sun's galactocentric distance, ~8.2 kpc). */
export const START_RADIUS_LY = 26700;

export const CONTRACTS_VERSION = 7;
