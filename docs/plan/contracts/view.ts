import type { CruiseState, LegSpec } from './cruise';
import type { GameEvent } from './events';
import type { GalaxyMap } from './galaxy';
import type { RunState, UpgradeOffer } from './run';
import type { SystemSpec } from './system';
import type { ReleasePreview, TransitState } from './transit';

/** Interfaces between the app and the presentation layers (render, audio, ui). */

export type QualityTier = 'low' | 'medium' | 'high' | 'ultra';
export interface QualitySettings {
  tier: QualityTier;
  /** 0.5..1 internal resolution scale (dynamic resolution moves it within the tier's range). */
  resolutionScale: number;
  painterly: boolean;
  pixelMode: boolean;
  /** 0..1 */
  bloom: number;
  /** Caps flashes and strobing (accessibility). */
  reducedFlashing: boolean;
  /** true = physically exact beaming exponents (05-relativity-spec §4). */
  exactBeaming: boolean;
  /** 0..1 camera shake. */
  shake: number;
}

export type GameMode = 'boot' | 'title' | 'map' | 'cruise' | 'transit' | 'upgrade' | 'finale' | 'ending';

export interface FrameInfo {
  /** Interpolation factor between prev and curr sim states, 0..1. */
  alpha: number;
  /** Real seconds since the previous rendered frame. */
  dt: number;
  /** Seconds since boot, for cosmetic animation only. */
  time: number;
}

export interface RenderStats {
  fps: number;
  cpuMs: number;
  gpuMs: number | null;
  drawCalls: number;
  triangles: number;
  resolutionScale: number;
}

/** Implemented by src/render/transit (item T2). */
export interface TransitView {
  load(spec: SystemSpec): Promise<void>;
  update(prev: TransitState, curr: TransitState, frame: FrameInfo, events: readonly GameEvent[], preview: ReleasePreview | null, path: Float32Array, pathCount: number): void;
  dispose(): void;
}
/** Implemented by src/render/cruise (item C2). */
export interface CruiseView {
  load(leg: LegSpec): Promise<void>;
  update(prev: CruiseState, curr: CruiseState, frame: FrameInfo, events: readonly GameEvent[]): void;
  dispose(): void;
}

/** Implemented by src/render/core (item R1) and extended by the views. */
export interface GameRenderer {
  init(canvas: HTMLCanvasElement, quality: QualitySettings): Promise<void>;
  setQuality(q: QualitySettings): void;
  resize(cssWidth: number, cssHeight: number, devicePixelRatio: number): void;
  setMode(mode: GameMode): void;
  /** 0 = Transit map camera (top-down, no relativity), 1 = Cruise chase camera. The app animates this during transitions. */
  setModeBlend(t: number): void;
  readonly transit: TransitView;
  readonly cruise: CruiseView;
  render(frame: FrameInfo): void;
  stats(): RenderStats;
  dispose(): void;
}

/** Implemented by src/audio (item A1). All methods are safe to call before init (they do nothing). */
export interface AudioApi {
  /** Must be called from a user gesture. */
  init(): Promise<void>;
  setVolumes(v: { master: number; music: number; sfx: number }): void;
  setMode(mode: GameMode): void;
  handleEvents(events: readonly GameEvent[]): void;
  /** Continuous parameters, called every rendered frame. */
  setParams(p: AudioParams): void;
  suspend(): void;
  resume(): void;
}
export interface AudioParams {
  beta: number;
  w: number;
  /** Tether angular speed rad/s, or 0 when free. */
  tetherOmega: number;
  /** 0..1 fraction of the tether's allowed sweep used. */
  tetherHeat: number;
  /** 0..1 ship heat. */
  heat: number;
  /** 0..1 how close the nearest lethal or damaging thing is. */
  danger: number;
  /** 0..1, 1 = starving. */
  hunger: number;
  /** Rapidity gain if released now, or 0. */
  dwPreview: number;
  /** Cruise: 1 while in flow, else 0. Optional (absent = 0). */
  flow?: number;
}

/** What the HUD shows. The app owns one HudModel and updates it; src/ui renders it (item U1). */
export interface HudModel {
  mode: GameMode;
  beta: number;
  gamma: number;
  w: number;
  /** Par rapidity for the current layer. */
  parW: number;
  /** Posted speed limit for the current stage as a rapidity (07-economy §7). Optional (absent = no marker). */
  limitW?: number;
  /** Tether angular speed, rad/s (0 when free). Optional. */
  spin?: number;
  /** Current pickup combo count (0 or absent = none). */
  combo?: number;
  /** Stars earned this run and the medal the current stage would earn now (0..3). Optional. */
  stars?: number;
  medalNow?: number;
  /** True when hunger is disabled: hide the snack clock and show snacks as healing treats. Optional. */
  hungerOff?: boolean;
  fuel: number;
  maxFuel: number;
  hull: number;
  maxHull: number;
  snacks: number;
  maxSnacks: number;
  boost: number;
  maxBoost: number;
  scrap: number;
  exotic: number;
  heat: number;
  tetherHeat: number;
  tethered: boolean;
  /** Rapidity gain if released now; null when not tethered. */
  dwPreview: number | null;
  shipYears: number;
  galaxyYears: number;
  distanceLy: number;
  /** Rations the current leg will cost at the current speed (Cruise), or null. */
  legCostPreview: number | null;
  systemName: string;
  regionName: string;
  /** Cruise: rings passed and total for the target destination. */
  ringsPassed: number;
  ringsTotal: number;
  score: number;
  /** Cruise: true while in flow. Optional (absent = false). */
  flow?: boolean;
  /** Cruise: 0..1 dodge readiness (1 = ready). Optional (absent = 1). */
  dodgeReady?: number;
}

/** Actions the UI can ask the app to perform. */
export interface UiActions {
  startRun(config: { seed: number | null; difficulty: RunState['config']['difficulty']; length: RunState['config']['length']; daily: boolean }): void;
  chooseDestination(nodeId: number): void;
  chooseUpgrade(cardIndex: number | null): void;
  /** Optional (v7, free draft): pays `offer.reroll` and publishes a new offer. Absent = the button is hidden. */
  rerollUpgrades?(): void;
  chooseLane(lane: number): void;
  pause(paused: boolean): void;
  abandonRun(): void;
  setQuality(q: Partial<QualitySettings>): void;
  setVolumes(v: { master: number; music: number; sfx: number }): void;
  backToTitle(): void;
}

/** Read-only data the UI screens need beyond the HUD. */
export interface UiData {
  run: RunState | null;
  map: GalaxyMap | null;
  offer: UpgradeOffer | null;
  /** Spec of the system about to be entered (revealed fully only when entryQuality allows). */
  nextSystem: SystemSpec | null;
  /** Next-layer nodes the navigator refuses because even perfect flying starves on the leg after them (07-economy §6, rule 3). Optional (absent = none). */
  closedNodes?: number[];
}
