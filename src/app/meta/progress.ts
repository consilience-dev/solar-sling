import { computed, type ReadonlySignal, type Signal, signal } from '@preact/signals';
import type {
  BalanceConfig,
  GalaxyMap,
  QualitySettings,
  QualityTier,
  ReasonId,
  RunConfig,
  RunState,
} from '@/contracts';
import type { TripLength } from '@/ui';
import {
  decodeSaveCode,
  encodeSaveCode,
  KeyStore,
  load,
  type SlotDef,
  save,
  unwrap,
  wrap,
} from '../persist';
import { runRules } from '../rules';
import { dailyConfig, shareText } from './daily';
import { codexKeysAt, PAINTS, type PaintId } from './milestones';
import { type Profile, profileSlot, tripOf, withDailyStarted, withRunEnded } from './profile';
import { REASON_RULES, type ReasonBonus, reasonBonus } from './reasons';
import { canSave, fitsMap, REASON_IDS, resumed, rulesOf, runSlot, type SavedRun } from './run-save';
import { qualityOf, type Settings, settingsSlot, withQuality } from './settings';

export type Unlock = { kind: 'codex'; key: string } | { kind: 'paint'; key: PaintId };

export interface ProgressOptions {
  balance: BalanceConfig;
  storage?: KeyStore;
  /** Quality for a player who has not chosen one. */
  tier?: QualityTier;
  /** The player's system asks for less motion. */
  reducedMotion?: boolean;
  /** Called once for each thing that is new, e.g. to show a message. */
  onUnlock?: (unlock: Unlock) => void;
}

/** What the end screen can show about a finished run. */
export interface RunSummary {
  /** Reason bonus included. */
  score: number;
  bonus: ReasonBonus;
  practice: boolean;
  /** Better than every earlier run of this difficulty and length. A short run has its own records. */
  isBest: boolean;
  newPaints: PaintId[];
  shareText: string;
}

/**
 * All that is kept between runs and between visits. Everything is stored as soon as it changes.
 *
 * A run goes: `begin`, then `checkpoint` whenever it reaches a new stage or menu and `takeOff` when the
 * player starts to fly, then `end`. After a reload `resume` takes the place of `begin`.
 */
export class Progress {
  readonly settings: Signal<Settings>;
  readonly profile: Signal<Profile>;
  /** The run that "Continue" goes on with. */
  readonly savedRun: Signal<SavedRun | null>;
  readonly codexUnlocked: ReadonlySignal<string[]>;
  readonly reasons: ReadonlySignal<ReasonId[]>;
  /** The length to offer first: the short one until the player has reached the Diner. */
  readonly suggestedTrip: ReadonlySignal<TripLength>;
  /** False when progress will be lost on closing the page. */
  readonly isPersistent: Signal<boolean>;

  private readonly store: KeyStore;
  private readonly balance: BalanceConfig;
  private readonly onUnlock: (unlock: Unlock) => void;
  private readonly slots: {
    settings: SlotDef<Settings>;
    profile: SlotDef<Profile>;
    run: SlotDef<SavedRun | null>;
  };

  constructor(options: ProgressOptions) {
    this.store = options.storage ?? new KeyStore();
    this.balance = options.balance;
    this.onUnlock = options.onUnlock ?? (() => {});
    this.slots = {
      settings: settingsSlot(options.reducedMotion, options.tier),
      profile: profileSlot,
      run: runSlot(options.balance),
    };
    this.settings = signal(load(this.store, this.slots.settings));
    this.profile = signal(load(this.store, this.slots.profile));
    this.savedRun = signal(load(this.store, this.slots.run));
    this.isPersistent = signal(this.store.isPersistent);
    this.codexUnlocked = computed(() => this.profile.value.codex);
    this.suggestedTrip = computed(() => (this.profile.value.stats.wins > 0 ? 'snack' : 'short'));
    this.reasons = computed(() => {
      const hasWon = this.profile.value.stats.wins > 0;
      return REASON_IDS.filter((id) => hasWon || REASON_RULES[id].unlock === 'start');
    });
  }

  get quality(): QualitySettings {
    return qualityOf(this.settings.peek());
  }

  /** Stores a change made on the settings screen and returns what the renderer should now use. */
  setQuality(patch: Partial<QualitySettings>): QualitySettings {
    this.keepSettings(withQuality(this.settings.peek(), patch));
    return this.quality;
  }

  updateSettings(patch: Partial<Omit<Settings, 'tier' | 'overrides'>>): void {
    this.keepSettings({ ...this.settings.peek(), ...patch });
  }

  /** The config to start a run with: daily runs are the same for everyone, locked reasons become hunger. */
  configFor(wanted: RunConfig): RunConfig {
    if (wanted.daily !== null) return dailyConfig(wanted.daily);
    const isOpen = this.reasons.peek().includes(wanted.reason);
    return isOpen ? wanted : { ...wanted, reason: 'hungry' };
  }

  /** A new run has started. A saved one that is still open counts as given up. */
  begin(run: RunState, map: GalaxyMap, short = false): void {
    const open = this.savedRun.peek();
    if (open) this.end({ ...open.run, status: 'abandoned', phase: 'ended', offer: null });
    let practice = false;
    if (run.config.daily !== null) {
      const started = withDailyStarted(this.profile.peek(), run.config.daily);
      practice = started === null;
      if (started) this.keepProfile(started);
    }
    const rules = rulesOf(runRules(this.balance, short));
    this.keepRun({ run: structuredClone(run), inFlight: false, practice, short, rules });
    this.unlock(run, tripOf(run, short), map);
  }

  /** Saves the run at the start of a stage or menu, and unlocks what it has earned by now. */
  checkpoint(run: RunState, map: GalaxyMap): void {
    const open = this.savedRun.peek();
    if (!open || !canSave(run)) return;
    this.keepRun({ ...open, run: structuredClone(run), inFlight: false });
    this.unlock(run, tripOf(run, open.short), map);
  }

  /** The player is steering: going back to the last checkpoint costs a tow from here on. */
  takeOff(): void {
    const open = this.savedRun.peek();
    if (open && !open.inFlight) this.keepRun({ ...open, inFlight: true });
  }

  /**
   * The saved run at the start of its stage, or null when there is none or it no longer fits the map.
   * A run saved on the map with a destination was on its way there.
   */
  resume(
    mapOf: (config: RunConfig, rules: BalanceConfig) => GalaxyMap,
  ): { run: RunState; map: GalaxyMap; balance: BalanceConfig } | null {
    const open = this.savedRun.peek();
    if (!open) return null;
    const balance = runRules(this.balance, open.short);
    const map = mapOf(open.run.config, balance);
    if (!fitsMap(open.run, map)) {
      this.keepRun(null);
      return null;
    }
    const run = resumed(open, balance);
    this.checkpoint(run, map);
    return { run, map, balance };
  }

  /** The scores to beat with the run in progress, or null where there is none yet. */
  bestsFor(run: RunState): {
    score: number | null;
    daily: number | null;
  } {
    const { difficulty, daily } = run.config;
    const trip = tripOf(run, this.savedRun.peek()?.short ?? false);
    const { best, daily: days } = this.profile.peek();
    return {
      score: best[difficulty][trip] || null,
      daily: (daily !== null && days[daily]?.best) || null,
    };
  }

  /** True when the run in progress would have earned the paint for Extra Spicy, had it not been a short one. */
  missesSpicyPaint({ status, config }: RunState): boolean {
    const isShort = this.savedRun.peek()?.short ?? false;
    const isNew = !this.profile.peek().paints.includes('chili');
    return isShort && isNew && status === 'won' && config.difficulty === 'spicy';
  }

  /** Seconds of the longest flow in a flight that has ended. */
  noteFlow(seconds: number): void {
    const profile = this.profile.peek();
    if (!(seconds > profile.stats.longestFlow)) return;
    this.keepProfile({ ...profile, stats: { ...profile.stats, longestFlow: seconds } });
  }

  /** Books a run that has ended. Null when it was booked before. */
  end(run: RunState, map?: GalaxyMap): RunSummary | null {
    const open = this.savedRun.peek();
    if (!open) return null;
    const { difficulty } = run.config;
    const trip = tripOf(run, open.short);
    const balance = runRules(this.balance, open.short);
    const before = this.profile.peek();
    const bonus = reasonBonus(run, balance);
    const score = run.score + bonus.points;
    this.keepRun(null);
    this.keepProfile(withRunEnded(before, run, score, { practice: open.practice, trip }, balance));
    return {
      score,
      bonus,
      practice: open.practice,
      isBest: score > before.best[difficulty][trip],
      newPaints: this.unlock(run, trip, map),
      shareText: shareText(run, score, open.practice, balance),
    };
  }

  /** Paints the saucer. Does nothing for a paint that is still locked. */
  choosePaint(paint: PaintId): void {
    const profile = this.profile.peek();
    if (profile.paints.includes(paint)) this.keepProfile({ ...profile, paint });
  }

  /** Everything as one line of text, to carry to another browser. */
  exportCode(): Promise<string> {
    return encodeSaveCode({
      settings: wrap(this.slots.settings, this.settings.peek()),
      profile: wrap(this.slots.profile, this.profile.peek()),
      run: wrap(this.slots.run, this.savedRun.peek()),
    });
  }

  /** Replaces everything with a save code. Returns false and changes nothing when any part is damaged. */
  async importCode(text: string): Promise<boolean> {
    const parts = await decodeSaveCode(text);
    if (!parts) return false;
    const settings = unwrap(this.slots.settings, parts.settings);
    const profile = unwrap(this.slots.profile, parts.profile);
    const run = unwrap(this.slots.run, parts.run);
    if (!settings || !profile || run === undefined) return false;
    this.keepSettings(settings);
    this.keepProfile(profile);
    this.keepRun(run);
    return true;
  }

  private unlock(run: RunState, trip: TripLength, map?: GalaxyMap): PaintId[] {
    const profile = this.profile.peek();
    const codex = (map ? codexKeysAt(run, map) : []).filter((key) => !profile.codex.includes(key));
    const paints = PAINTS.filter(
      (p) => !profile.paints.includes(p.id) && p.isEarned(run, trip),
    ).map((p) => p.id);
    if (codex.length + paints.length === 0) return [];
    this.keepProfile({
      ...profile,
      codex: [...profile.codex, ...codex],
      paints: [...profile.paints, ...paints],
    });
    for (const key of codex) this.onUnlock({ kind: 'codex', key });
    for (const key of paints) this.onUnlock({ kind: 'paint', key });
    return paints;
  }

  private keepSettings(value: Settings): void {
    this.keep(this.slots.settings, this.settings, value);
  }

  private keepProfile(value: Profile): void {
    this.keep(this.slots.profile, this.profile, value);
  }

  private keepRun(value: SavedRun | null): void {
    this.keep(this.slots.run, this.savedRun, value);
  }

  private keep<T>(slot: SlotDef<T>, live: Signal<T>, value: T): void {
    live.value = value;
    if (value === null) this.store.remove(slot.key);
    else save(this.store, slot, value);
    this.isPersistent.value = this.store.isPersistent;
  }
}
