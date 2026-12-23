import type { Profiles } from './types';

/** 07-economy §7. Stand-ins until B1 publishes its own table. */
export const PROFILES: Profiles = {
  ace: { name: 'ace', timingSigmaMs: 0, blunderRate: 0, greed: 0.5, cruiseSkill: 1 },
  expert: { name: 'expert', timingSigmaMs: 25, blunderRate: 0.03, greed: 0.6, cruiseSkill: 0.95 },
  good: { name: 'good', timingSigmaMs: 45, blunderRate: 0.1, greed: 0.5, cruiseSkill: 0.85 },
  average: { name: 'average', timingSigmaMs: 75, blunderRate: 0.2, greed: 0.5, cruiseSkill: 0.7 },
  novice: { name: 'novice', timingSigmaMs: 120, blunderRate: 0.35, greed: 0.4, cruiseSkill: 0.5 },
  /** Not in 07 §7: someone's first evening with the game. */
  beginner: {
    name: 'beginner',
    timingSigmaMs: 170,
    blunderRate: 0.6,
    greed: 0.3,
    cruiseSkill: 0.4,
  },
};
