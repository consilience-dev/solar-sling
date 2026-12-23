/**
 * Perks that change how the ship plays (07-economy §4). A perk belongs in this list only once the sims
 * honour its modifiers, because everything listed here is offered to the player.
 */
import { TAU } from '@/core/dmath';
import type { PerkDef } from './perks';

const scrap = (amount: number) => ({ scrap: amount, exotic: 0 });
const ONE_EXOTIC = { scrap: 0, exotic: 1 };

export const PLAYSTYLE_PERKS: readonly PerkDef[] = [
  { id: 'longLine', cost: scrap(35), mul: { anchorRingMul: 1.2, reelMul: 0.8 } },
  { id: 'coldLine', cost: scrap(45), add: { maxTetherAngle: TAU } },
  { id: 'cometTail', cost: scrap(40), mods: { tail: 4 } },
  { id: 'doubleDodge', cost: ONE_EXOTIC, mods: { dodge2: 1 } },
  { id: 'wreckingBall', cost: scrap(45), mods: { wreck: 0.03 } },
  { id: 'secondHelping', cost: scrap(40), mods: { heal2: 1 } },
];
