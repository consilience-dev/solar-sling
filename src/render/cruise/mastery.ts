import type { CruiseState, GameEvent } from '@/contracts';

/**
 * Dodge and flow fields of contracts v2 (04-cruise-spec §3a), read defensively so the view works
 * with states from before them. Once v2 is on main this file can shrink to plain field reads.
 */
interface MasteryFields {
  dodgeCooldown?: number;
  dodgeTimer?: number;
  flowActive?: boolean;
  flowTimer?: number;
}

export interface Mastery {
  /** 1 = the dodge is ready. */
  dodgeReady: number;
  dodging: boolean;
  flow: boolean;
}

const DEFAULT_COOLDOWN = 1.5;

export function readMastery(s: CruiseState, out: Mastery): Mastery {
  const m = s as CruiseState & MasteryFields;
  const { dodgeCooldown } = s.balance.cruise as { dodgeCooldown?: number };
  const full = dodgeCooldown || DEFAULT_COOLDOWN;
  out.dodgeReady = 1 - Math.min(1, Math.max(0, (m.dodgeCooldown ?? 0) / full));
  out.dodging = (m.dodgeTimer ?? 0) > 0;
  out.flow = m.flowActive ?? false;
  return out;
}

export type CruiseFxEvent =
  | Exclude<GameEvent, { type: 'ringPass' }>
  | { type: 'ringPass'; destination: number; index: number; clean?: boolean }
  | { type: 'dodge'; x: number; y: number; z: number }
  | { type: 'dodgeReset' }
  | { type: 'demolish'; hazard: number }
  | { type: 'flowStart' }
  | { type: 'flowEnd'; seconds: number };
