import type { GameMode } from '@/contracts';
import type { CinematicKind, Transitions } from '@/render/transitions';

const TUNING = {
  /** Each swoop is shown in full this many times per run, and shortened after that. */
  fullSwoops: 2,
};

/** The camera moves between stages, over endings and behind the title. */
export interface CameraMoves {
  /** True while a move between two stages plays, which holds the simulation. */
  readonly active: boolean;
  /** From the slingshot to the flight. */
  depart(): void;
  /** From the flight to the slingshot. */
  arrive(): void;
  over(kind: CinematicKind): void;
  /** Hurries the move along. `now` ends it at once, also when no frames are drawn. */
  skip(now?: boolean): void;
  /** Call when a run starts. */
  reset(): void;
}

/** For the plain views and for tests: every stage simply cuts to the next. */
export const NO_MOVES: CameraMoves = {
  active: false,
  depart() {},
  arrive() {},
  over() {},
  skip() {},
  reset() {},
};

type Player = Pick<Transitions, 'active' | 'play' | 'cinematic' | 'skip' | 'reset'>;

/** `isReal` tells whether both WebGL views are in use. The plain views cannot be filmed. */
export function cameraMoves(player: Player, isReal: () => boolean): CameraMoves {
  const played = { depart: 0, arrive: 0 };
  const swoop = (kind: 'depart' | 'arrive') => {
    if (!isReal()) return;
    void player.play(kind, { quick: played[kind]++ >= TUNING.fullSwoops });
  };
  return {
    get active() {
      return isReal() && player.active;
    },
    depart: () => swoop('depart'),
    arrive: () => swoop('arrive'),
    over(kind) {
      if (isReal()) player.cinematic(kind);
    },
    skip: (now) => player.skip(now),
    reset() {
      played.depart = 0;
      played.arrive = 0;
      player.reset();
    },
  };
}

/** The camera for the way a stage ended, or null when play simply goes on. */
export function endingCamera(mode: GameMode, outcome: string): CinematicKind | null {
  if (outcome === 'docked') return mode === 'finale' ? 'dock' : null;
  if (outcome === 'destroyed' || outcome === 'swallowed' || outcome === 'starved') return outcome;
  return null;
}
