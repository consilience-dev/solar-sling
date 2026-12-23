import type { ResourceKind } from './run';

export type DamageCause = 'planet' | 'star' | 'asteroid' | 'beam' | 'flare' | 'heat' | 'shell' | 'dust' | 'rogue' | 'debris';
export type DeathCause = 'hull' | 'horizon' | 'starved';
export type SlingQuality = 'perfect' | 'good' | 'ok' | 'bad';

/**
 * Discrete happenings emitted by the sims (state.events, cleared at the start of each step).
 * Positions are in the emitting mode's frame (su for Transit, cu for Cruise; z = 0 in Transit).
 */
export type GameEvent =
  // Transit
  | { type: 'tetherEngage'; body: number; radius: number; wRel: number }
  | { type: 'tetherRelease'; body: number; dw: number; w: number; bearing: number; forced: boolean; quality: SlingQuality }
  | { type: 'tetherOverheat'; body: number }
  | { type: 'collision'; body: number; x: number; y: number }
  | { type: 'flareWarn'; hazard: number; event: number }
  | { type: 'shellHit'; hazard: number; kick: number }
  | { type: 'exit'; bearing: number; w: number }
  | { type: 'dockProgress'; fraction: number }
  | { type: 'docked'; body: number }
  // Cruise
  | { type: 'ringPass'; destination: number; index: number; clean: boolean }
  | { type: 'dodge'; x: number; y: number; z: number }
  | { type: 'dodgeReset' }
  | { type: 'demolish'; hazard: number }
  | { type: 'flowStart' }
  | { type: 'flowEnd'; seconds: number }
  | { type: 'ringMiss'; destination: number; index: number }
  | { type: 'flyby'; hazard: number; dw: number }
  | { type: 'arrive'; nodeId: number; entryQuality: number; missDistance: number; towed: boolean }
  // Both
  | { type: 'pickup'; kind: ResourceKind; amount: number; id: number; x: number; y: number; z: number; combo?: number }
  | { type: 'scoop'; kind: ResourceKind; amount: number }
  | { type: 'boost'; dw: number; oberth: number }
  | { type: 'damage'; amount: number; cause: DamageCause; hull: number }
  | { type: 'bumper'; cause: DamageCause }
  | { type: 'heatWarning'; level: number }
  | { type: 'stun'; seconds: number }
  | { type: 'fuelEmpty' }
  | { type: 'snacksLow'; rations: number }
  | { type: 'death'; cause: DeathCause };

export type GameEventType = GameEvent['type'];
