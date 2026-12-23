import type { UiSound } from '@/audio';
import type {
  AudioApi,
  AudioParams,
  BalanceConfig,
  CruisePolicy,
  CruiseSimApi,
  CruiseView,
  FrameInfo,
  GalaxyMap,
  GameMode,
  RegionId,
  RunState,
  SystemSpec,
  TransitPolicy,
  TransitSimApi,
  TransitView,
} from '@/contracts';
import type { UiStore } from '@/ui';
import type { CameraMoves } from './camera-moves';
import type { ContentSource } from './content';
import type { Crew } from './crew';
import type { InputSource } from './input/source';
import type { FixedLoop } from './loop';
import type { Progress } from './meta';
import type { RunTally } from './tally';
import type { Coach } from './tutorial/coach';

/** One entry of the mode machine. */
export interface Mode {
  enter(): void;
  /** One simulation tick. */
  tick(): void;
  /** Once per rendered frame, after the ticks. */
  frame(frame: FrameInfo): void;
  exit(): void;
}

/** A cruise view may offer the target cam (04-cruise-spec §7). */
export type FlightView = CruiseView & { setTargetCam?(on: boolean): void };

/** The audio contract plus what the synthesised music needs. */
export interface MusicalAudio extends Omit<AudioApi, 'setParams'> {
  /** `dwBest`: gain of the best release on the current circle, for the tether hum. */
  setParams(params: AudioParams & { dwBest?: number; pace?: number }): void;
  /** The sting for the medal of a system: 1 bronze, 2 silver, 3 gold. */
  playMedal?(medal: 0 | 1 | 2 | 3): void;
  setRegion?(region: RegionId): void;
  playUi?(name: UiSound): void;
  setSeed?(seed: number): void;
}

/** Everything the game needs from outside. Tests pass fakes, `boot.ts` passes the real ones. */
export interface GameDeps {
  balance: BalanceConfig;
  transit: TransitSimApi;
  cruise: CruiseSimApi;
  content: ContentSource;
  views: { transit: TransitView; cruise: FlightView };
  audio: MusicalAudio;
  /** Camera moves between the stages. */
  moves: CameraMoves;
  input: InputSource;
  loop: FixedLoop;
  store: UiStore;
  crew: Crew;
  tally: RunTally;
  /** Lessons and hints. It only acts in runs that a player started. */
  coach: Coach;
  /** Saves and unlocks. Tests may leave it out. */
  progress?: Progress;
  bots: { transit(): TransitPolicy; cruise(): CruisePolicy };
  onError(error: unknown): void;
}

/** The run in progress and what the modes share about it. */
export interface Session {
  run: RunState;
  map: GalaxyMap;
  /** The rules of this run. A short run has its own, see `runRules`. */
  balance: BalanceConfig;
  /** System being flown or last flown. */
  spec: SystemSpec | null;
  /** What is saved and booked for this run. Null for a practice run, which leaves no trace. */
  progress: Progress | null;
}

/** What a mode may do to the game around it. */
export interface GameContext {
  readonly deps: GameDeps;
  readonly session: Session;
  readonly autoplay: boolean;
  /** Moves to the mode the run's phase asks for. */
  followRun(): void;
  go(mode: GameMode): void;
  /** Tells the interface that the run, map or offer changed. */
  publish(): void;
}
