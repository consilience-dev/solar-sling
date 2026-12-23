/**
 * Perks that change how the ship plays (07-economy §4). A perk belongs in this list only once the sims
 * honour its modifiers, because everything listed here is offered to the player.
 */
import { TAU } from '@/core/dmath';
import type { PerkDef } from './perks';

const scrap = (amount: number) => ({ scrap: amount, exotic: 0 });
const ONE_EXOTIC = { scrap: 0, exotic: 1 };

export const PLAYSTYLE_PERKS: readonly PerkDef[] = [
  { id: 'whipcrack', cost: scrap(50), mods: { whip: 0.25 } },
  { id: 'winchMotor', cost: scrap(35), mul: { reelMul: 1.4 } },
  { id: 'flywheel', cost: scrap(45), mul: { windMul: 1.3, maxTetherAngle: 0.5 } },
  { id: 'afterburner', cost: scrap(40), mods: { after: 0.25 } },
  { id: 'chainLightning', cost: scrap(50), mods: { chain: 1 } },
  { id: 'ricochetPlating', cost: scrap(40), mods: { ricochet: 1 } },
  { id: 'solarSail', cost: ONE_EXOTIC, mods: { sail: 1 } },
  { id: 'gravitySurfer', cost: scrap(40), mods: { surf: 0.04 } },
  { id: 'longLine', cost: scrap(35), mul: { anchorRingMul: 1.2, reelMul: 0.8 } },
  { id: 'coldLine', cost: scrap(45), add: { maxTetherAngle: TAU }, mods: { cold: 0.1 } },
  { id: 'cometTail', cost: scrap(40), mods: { tail: 4 } },
  { id: 'doubleDodge', cost: ONE_EXOTIC, mods: { dodge2: 1 } },
  { id: 'wreckingBall', cost: scrap(45), mods: { wreck: 0.03 } },
  { id: 'secondHelping', cost: scrap(40), mods: { heal2: 1 } },
];
