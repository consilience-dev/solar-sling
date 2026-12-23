/**
 * Test fixture: the balance before the first playtest, with hunger on. The hunger rules stay in the code for
 * other modes, and tests of mechanics need numbers that a new tuning cannot move. Not for use in the game.
 */
import { type BalanceConfig, DEFAULT_BALANCE as D } from '@/contracts/balance';

export const BEFORE_PLAYTEST: BalanceConfig = {
  ...D,
  run: {
    ...D.run,
    startW: 0.3,
    start: { fuel: 60, snacks: 5, scrap: 0, exotic: 0, boost: 1, hull: 4 },
  },
  hunger: { ...D.hunger, starveMode: 'death', snackHeal: 0 },
  transit: { ...D.transit, steerFuelPerSecond: 12 },
  cruise: { ...D.cruise, ringCount: 5, ringRadius: 60, lateralSpreadCu: 1500 },
  par: { ...D.par, leadCap: 0.6 },
  difficulty: {
    appetizer: { hungerMul: 0.8, startSnacksBonus: 1.5, hullBonus: 1, starve: 'death' },
    main: { hungerMul: 1, startSnacksBonus: 0, hullBonus: 0, starve: 'death' },
    spicy: { hungerMul: 1.2, startSnacksBonus: -0.5, hullBonus: -1, starve: 'death' },
  },
};
