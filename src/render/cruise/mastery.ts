import type { CruiseState } from '@/contracts';

/** Dodge and flow (04-cruise-spec §3a) as the drawing code needs them. */
export interface Mastery {
  /** 1 = the dodge is ready. */
  dodgeReady: number;
  dodging: boolean;
  flow: boolean;
}

export function readMastery(s: CruiseState, out: Mastery): Mastery {
  const { dodgeCooldown } = s.balance.cruise;
  out.dodgeReady = 1 - Math.min(1, Math.max(0, s.dodgeCooldown / dodgeCooldown));
  out.dodging = s.dodgeTimer > 0;
  out.flow = s.flowActive;
  return out;
}
