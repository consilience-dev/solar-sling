import type { FrameInfo, GameMode, RunConfig, RunPhase } from '@/contracts';
import { C_SU, ShipMode } from '@/contracts';
import { hashString } from '@/core';
import { run as runLogic } from '@/sim';
import type { UiStore } from '@/ui';
import type { SchoolLesson } from '@/ui/tutorial';
import { endingCamera } from './camera-moves';
import { paceRapidity } from './hud';
import { CruiseMode } from './modes/cruise';
import { endingMode, mapMode, titleMode, upgradeMode } from './modes/menus';
import { TransitMode } from './modes/transit';
import { holdPace, Pace, paceOf } from './pace';
import { runRules } from './rules';
import { skipToFirstFlight } from './tutorial/school';
import type { GameContext, GameDeps, Mode, Session } from './types';

const PHASE_MODE: Record<RunPhase, GameMode> = {
  map: 'map',
  cruise: 'cruise',
  transit: 'transit',
  upgrade: 'upgrade',
  finale: 'finale',
  ended: 'ending',
};
const FLYING: ReadonlySet<GameMode> = new Set<GameMode>(['transit', 'cruise', 'finale']);

/** The mode machine: walks a run through its phases and feeds the views, the sound and the interface. */
export class Game implements GameContext {
  /** Every mode entered since the last run began, for tests. */
  readonly visited: GameMode[] = [];
  autoplay = false;

  private current: Session | null = null;
  private readonly pace = new Pace();
  private modeName: GameMode = 'boot';
  private lastAlpha = 0;
  private readonly transit: TransitMode;
  private readonly finale: TransitMode;
  private readonly cruise: CruiseMode;
  private readonly map: ReturnType<typeof mapMode>;
  private readonly upgrade: ReturnType<typeof upgradeMode>;
  private readonly modes: Record<GameMode, Mode | null>;

  constructor(readonly deps: GameDeps) {
    this.transit = new TransitMode(this, 'transit');
    this.finale = new TransitMode(this, 'finale');
    this.cruise = new CruiseMode(this);
    this.map = mapMode(this);
    this.upgrade = upgradeMode(this);
    this.modes = {
      boot: null,
      title: titleMode(this),
      map: this.map,
      cruise: this.cruise,
      transit: this.transit,
      upgrade: this.upgrade,
      finale: this.finale,
      ending: endingMode(this),
    };
  }

  get mode(): GameMode {
    return this.modeName;
  }

  get session(): Session {
    if (!this.current) throw new Error('game: no run has started');
    return this.current;
  }

  get hasRun(): boolean {
    return this.current !== null;
  }

  get transitState() {
    return this.modeName === 'finale' ? this.finale.state : this.transit.state;
  }

  get cruiseState() {
    return this.cruise.state;
  }

  /** Runs what `dt` real seconds are worth and returns the interpolation factor. Waits for the view first. */
  advance(dt: number): number {
    const { loop, moves, input, coach } = this.deps;
    if (moves.active) {
      if (input.devices.takeSkip()) moves.skip();
      return 0;
    }
    if (this.isLoading) return 0;
    // A lesson is pointing at something. The picture stays exactly where it is.
    if (coach.isHalted) return this.lastAlpha;
    loop.pace = FLYING.has(this.modeName) ? this.flightPace(dt) : 1;
    loop.pace *= coach.pace();
    this.lastAlpha = loop.advance(dt, () => this.tick());
    return this.lastAlpha;
  }

  private flightPace(dt: number): number {
    const { balance } = this.session;
    const { cruiseState: flight, transitState: sling } = this;
    // The last picture of a lost ship stays up for real seconds, however fast it was.
    const outcome = this.modeName === 'cruise' ? flight?.outcome : sling?.outcome;
    if (outcome && endingCamera(this.modeName, outcome)) return 1;
    if (this.modeName === 'cruise')
      return flight ? this.pace.follow(paceOf('cruise', flight.w, balance), dt) : 1;
    if (!sling) return 1;
    // On the line the speed swings up and down, so the pace stays with the speed of the grab.
    const pace = this.pace.follow(paceOf('transit', paceRapidity(sling), balance), dt);
    // Braking around the central black hole is a long job, not a moment to aim at.
    const isBraking = this.modeName === 'finale' && sling.tBody === 0;
    const isHeld = sling.mode === ShipMode.Tethered && !isBraking;
    const omega = isHeld ? (C_SU * Math.tanh(sling.tWRel)) / sling.tRadius : 0;
    return this.pace.focused(pace, isHeld ? holdPace(omega, balance) : null, dt);
  }

  /** True while the picture of the current stage is not there yet. */
  get isLoading(): boolean {
    if (this.modeName === 'cruise') return this.cruise.isLoading;
    if (this.modeName === 'finale') return this.finale.isLoading;
    return this.modeName === 'transit' && this.transit.isLoading;
  }

  /** True while the player steers the ship, so the devices belong to the game. */
  get isFlying(): boolean {
    if (!FLYING.has(this.modeName) || this.deps.store.paused.peek()) return false;
    return this.modeName === 'cruise' || !this.isChoosingLane;
  }

  get isChoosingLane(): boolean {
    if (this.modeName === 'transit') return this.transit.isChoosingLane;
    return this.modeName === 'finale' && this.finale.isChoosingLane;
  }

  /**
   * `taught` turns the lessons and hints on. A `school` run goes straight to the lesson asked for. A `short`
   * one is the snack run of a new player, with three systems and the Diner.
   */
  startRun(
    config: RunConfig,
    {
      taught = false,
      school,
      short = false,
    }: { taught?: boolean; school?: SchoolLesson; short?: boolean } = {},
  ): void {
    if (this.modeName !== 'title' && this.modeName !== 'ending') return;
    const { deps } = this;
    // Flight School leaves the saved run and the records alone.
    const progress = school ? null : (deps.progress ?? null);
    const fair = progress?.configFor(config) ?? config;
    const balance = runRules(deps.balance, short);
    const run = runLogic.createRun(fair, balance);
    const map = deps.content.map(fair, balance);
    if (school) deps.coach.forget(school);
    this.prepareRun({ run, map, balance, spec: null, progress }, taught, school !== undefined);
    deps.tally.startRun();
    deps.crew.say('runStart');
    progress?.begin(run, map, short);
    if (school === 'flight') this.practiseFlight();
    else this.followRun();
  }

  /** Goes on with the saved run from the start of its stage. Does nothing when there is none. */
  resumeRun(): void {
    if (this.modeName !== 'title') return;
    const { content, progress, tally } = this.deps;
    const saved = progress?.resume((config, rules) => content.map(config, rules));
    if (!progress || !saved) return;
    const { run } = saved;
    this.prepareRun({ ...saved, spec: null, progress }, true);
    tally.startRun(false);
    // A run saved on the map with a destination was on its way there.
    if (run.phase === 'map' && run.targetNodeId >= 0) this.go('cruise');
    else this.followRun();
  }

  private prepareRun(session: Session, taught: boolean, isSchool = false): void {
    const { deps } = this;
    this.visited.length = 0;
    this.current = session;
    deps.moves.reset();
    deps.input.startRecording();
    deps.store.toasts.value = [];
    deps.coach.startRun(taught && !this.autoplay, isSchool);
    deps.crew.startRun();
    deps.audio.setSeed?.(session.run.config.seed);
  }

  private practiseFlight(): void {
    const { run, map } = this.session;
    const home = this.deps.content.system(map, run.nodeId);
    skipToFirstFlight(run, map, home, this.session.balance);
    this.go('cruise');
  }

  followRun(): void {
    this.go(PHASE_MODE[this.session.run.phase]);
  }

  go(next: GameMode): void {
    const { deps } = this;
    this.modes[this.modeName]?.exit();
    this.modeName = next;
    this.visited.push(next);
    deps.loop.reset();
    this.pace.reset();
    // Messages about the last stage would lie over the choices of the next one.
    deps.store.toasts.value = [];
    deps.audio.setMode(next);
    if (this.current) deps.audio.setRegion?.(this.regionOfRun(this.current));
    // Before the mode starts, because a flight changes the run at once.
    if (this.current && next !== 'title')
      this.current.progress?.checkpoint(this.current.run, this.current.map);
    // The mode prepares its data first, so the interface never draws a new screen from old data.
    deps.coach.enterMode(next);
    this.modes[next]!.enter();
    if (this.modeName === next) deps.store.mode.value = next;
  }

  publish(): void {
    const { run, map, spec } = this.session;
    const offer = run.offer && { ...run.offer, cards: [...run.offer.cards] };
    // Copies, because the interface only notices new objects.
    this.deps.store.data.value = { run: { ...run }, map, offer, nextSystem: spec };
    const { choosingLane } = this.deps.store;
    if (choosingLane) choosingLane.value = this.isChoosingLane;
  }

  /** One simulation tick. Returns false when the mode changed, so the frame's remaining time is dropped. */
  tick(): boolean {
    const visits = this.visited.length;
    this.modes[this.modeName]?.tick();
    // A stop stands still from the tick it begins in, however many more this frame had to run.
    return this.visited.length === visits && !this.deps.coach.isHalted;
  }

  frame(frame: FrameInfo): void {
    const { store, crew, coach, moves } = this.deps;
    coach.isShipAway = moves.active || this.isLoading;
    if (!store.paused.peek()) {
      if (!coach.isHalted) crew.advance(frame.dt);
      coach.frame(frame.dt);
    }
    this.modes[this.modeName]?.frame(coach.isHalted ? { ...frame, dt: 0 } : frame);
  }

  chooseDestination(nodeId: number): void {
    if (this.modeName === 'map') this.map.choose(nodeId);
  }

  chooseUpgrade(card: number | null): void {
    if (this.modeName === 'upgrade') this.upgrade.choose(card);
  }

  rerollUpgrades(): void {
    if (this.modeName === 'upgrade') this.upgrade.reroll();
  }

  chooseLane(lane: number): void {
    if (this.modeName === 'transit') this.transit.chooseLane(lane);
    else if (this.modeName === 'finale') this.finale.chooseLane(lane);
  }

  pause(paused: boolean): void {
    const { store, audio, input } = this.deps;
    if (store.paused.peek() === paused) return;
    store.paused.value = paused;
    input.devices.reset();
    if (paused) audio.suspend();
    else audio.resume();
  }

  abandonRun(): void {
    if (!this.current || this.current.run.phase === 'ended') return;
    this.pause(false);
    // The run logic has no function for giving up, so the app closes the run itself.
    const { run } = this.current;
    run.status = 'abandoned';
    run.phase = 'ended';
    run.offer = null;
    this.go('ending');
  }

  backToTitle(): void {
    this.pause(false);
    this.go('title');
  }

  private regionOfRun({ run, map }: Session) {
    return map.nodes[run.nodeId]!.region;
  }
}

/** The part of `UiActions` that is about the run. */
export function runActions(
  game: Game,
  clock: { today(): string; randomSeed(): number },
): Omit<UiStore['actions'], 'setQuality' | 'setVolumes'> {
  return {
    startRun({ seed, difficulty, length, daily }) {
      const today = daily ? clock.today() : null;
      game.startRun(
        {
          seed: today ? hashString(today) : (seed ?? clock.randomSeed()),
          difficulty,
          length: length === 'short' ? 'snack' : length,
          reason: 'hungry',
          daily: today,
        },
        { taught: true, short: length === 'short' && !daily },
      );
    },
    chooseDestination: (id) => game.chooseDestination(id),
    chooseUpgrade: (card) => game.chooseUpgrade(card),
    rerollUpgrades: () => game.rerollUpgrades(),
    chooseLane: (lane) => game.chooseLane(lane),
    pause: (paused) => game.pause(paused),
    abandonRun: () => game.abandonRun(),
    backToTitle: () => game.backToTitle(),
  };
}
