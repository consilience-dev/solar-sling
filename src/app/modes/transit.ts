import type {
  BodyState,
  FrameInfo,
  GameMode,
  ReleasePreview,
  TransitPolicy,
  TransitState,
} from '@/contracts';
import { C_SU, SHIP_RADIUS_SU } from '@/contracts';
import { run as runLogic } from '@/sim';
import { doggyBag } from '@/ui/screens/upgrade';
import { menuHud, transitHud } from '../hud';
import type { GameContext, Mode } from '../types';
import { Stage } from './stage';

const TUNING = {
  /** Ticks between points of the predicted path, and the most points kept. */
  pathStride: 3,
  pathPoints: 400,
  /** Distance to a surface, su, at which danger starts to be heard. */
  dangerRange: 25,
  autoplayLaneTicks: 30,
};

/** The slingshot stage, for ordinary systems and for the finale. */
export class TransitMode implements Mode {
  private readonly stage: Stage;
  private prev: TransitState | null = null;
  private curr: TransitState | null = null;
  private pilot: TransitPolicy | null = null;
  private waited = 0;
  private plotting = false;
  private readonly path = new Float32Array(TUNING.pathPoints * 2);
  private readonly preview: ReleasePreview = { w: 0, dw: 0, bearing: 0, wBest: 0, bearingBest: 0 };
  private readonly body: BodyState = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };

  constructor(
    private readonly game: GameContext,
    private readonly mode: GameMode,
  ) {
    this.stage = new Stage(game);
  }

  get state(): TransitState | null {
    return this.curr;
  }

  /** True while the picture of this stage is not there yet. */
  get isLoading(): boolean {
    return this.curr !== null && this.stage.isLoading;
  }

  /** True while the player is choosing an entry lane. */
  get isChoosingLane(): boolean {
    return this.curr === null && !this.plotting;
  }

  /** True while the system is still being prepared. */
  get isPlotting(): boolean {
    return this.plotting;
  }

  enter(): void {
    this.game.session.spec = null;
    this.stage.reset();
    this.prev = null;
    this.curr = null;
    this.waited = 0;
    this.plotting = true;
    this.game.deps.store.hud.value = menuHud(this.game.session, this.mode, this.game.deps.balance);
    this.arrive();
    if (this.plotting) this.game.publish();
  }

  /** Enters the system as soon as it is ready. */
  private arrive(): void {
    const { deps, session } = this.game;
    const { run, map } = session;
    const spec = deps.content.system(map, run.nodeId);
    if (!spec) return;
    this.plotting = false;
    session.spec = spec;
    this.stage.load(deps.views.transit.load(spec));
    deps.store.hud.value = menuHud(session, this.mode, deps.balance);
    if (deps.coach.picksLane || !runLogic.laneChoiceAllowed(run)) this.launch(this.defaultLane());
    this.game.publish();
    deps.crew.say(this.mode === 'finale' ? 'finaleStart' : 'systemEnter', spec);
  }

  chooseLane(lane: number): void {
    if (this.isChoosingLane && this.game.session.spec?.entryLanes[lane]) {
      this.launch(lane);
      this.game.publish();
    }
  }

  tick(): void {
    const { deps } = this.game;
    const { curr, prev } = this;
    if (this.plotting) {
      this.arrive();
      return;
    }
    if (!curr || !prev) {
      if (this.game.autoplay && ++this.waited >= TUNING.autoplayLaneTicks)
        this.chooseLane(this.defaultLane());
      return;
    }
    deps.transit.copyInto(prev, curr);
    if (curr.outcome === null) {
      const input = deps.input.readTransit(curr, this.game.autoplay ? this.autopilot() : null);
      deps.coach.readTransit(curr, input);
      deps.transit.step(curr, input);
      this.stage.forward(curr.events);
      // Back in time: nothing lies between the two states to draw.
      if (deps.coach.afterTransit(curr)) deps.transit.copyInto(prev, curr);
    } else if (this.stage.outro(this.mode, curr.outcome)) {
      this.finish(curr);
      this.game.followRun();
    }
  }

  frame(frame: FrameInfo): void {
    const { deps, session } = this.game;
    const { curr, prev } = this;
    if (!curr || !prev) return;
    const tethered = deps.transit.releasePreview(curr, this.preview);
    const preview = tethered ? this.preview : null;
    const count = deps.transit.predict(
      curr,
      deps.coach.previewSeconds(curr.stats.predictorSeconds),
      TUNING.pathStride,
      this.path,
    );
    this.stage.draw((events) =>
      deps.views.transit.update(prev, curr, frame, events, preview, this.path, count),
    );
    const hud = transitHud(session, this.mode, curr, preview, deps.balance);
    deps.store.hud.value = hud;
    deps.crew.speed(hud.beta);
    deps.audio.setParams({
      beta: hud.beta,
      w: curr.w,
      tetherOmega: tethered ? (C_SU * Math.tanh(curr.tWRel)) / curr.tRadius : 0,
      tetherHeat: hud.tetherHeat,
      heat: curr.heat,
      danger: this.danger(curr),
      hunger: Math.max(0, 1 - curr.res.snacks / curr.stats.maxSnacks),
      dwPreview: preview?.dw ?? 0,
      pace: deps.loop.pace,
      dwBest: preview ? preview.wBest - curr.tWIn : 0,
    });
  }

  /** Books the result, with what a kiosk hands its guest. */
  private finish(curr: TransitState): void {
    const { deps, session } = this.game;
    const { run, map, spec } = session;
    const result = deps.transit.result(curr);
    const before = result.res.snacks;
    if (result.outcome === 'docked') {
      const rations = deps.content.kioskRations?.(run.nodeId) ?? 0;
      result.res.snacks = Math.max(before, Math.min(run.stats.maxSnacks, before + rations));
    }
    const dwAce = deps.content.aceGainOf?.(run.nodeId) ?? 0;
    const { medal } = runLogic.applyTransitResult(run, map, spec!, result, dwAce, deps.balance);
    if (medal) deps.audio.playMedal?.(medal);
    const isGuest = result.outcome === 'docked' && spec!.archetype === 'outpost';
    doggyBag.value = isGuest ? Math.max(0, run.res.snacks - before) : 0;
  }

  exit(): void {
    this.plotting = false;
    this.prev = null;
    this.curr = null;
    this.pilot = null;
  }

  private launch(lane: number): void {
    const { deps, session } = this.game;
    const { run, map, spec } = session;
    const balance = runLogic.stageBalance(run, map, deps.balance);
    const entry = runLogic.beginTransit(run, spec!, lane, balance, this.defaultLane());
    this.curr = deps.transit.create(spec!, entry, run.stats, run.res, balance);
    this.prev = deps.transit.clone(this.curr);
    // The very first stage opens on the title or on nothing, so there is no flight to arrive from.
    if (run.history.length > 0) deps.moves.arrive();
    deps.input.devices.reset();
    deps.coach.enterTransit(this.curr);
  }

  /** The lane that is safe with hands off: the certified one, else the centre. */
  private defaultLane(): number {
    const { deps, session } = this.game;
    const lanes = session.spec!.entryLanes;
    const certified = deps.content.defaultLane?.(session.run.nodeId);
    if (certified !== undefined && lanes[certified]) return certified;
    return Math.max(
      0,
      lanes.findIndex((l) => l.label === 'centre'),
    );
  }

  private autopilot(): TransitPolicy {
    if (!this.pilot) {
      this.pilot = this.game.deps.bots.transit();
      this.pilot.reset(this.curr!);
    }
    return this.pilot;
  }

  /** 0..1, how close the nearest solid body is. */
  private danger(s: TransitState): number {
    let nearest = Number.POSITIVE_INFINITY;
    for (const { id, collide } of s.spec.bodies) {
      if (collide === 'none') continue;
      const b = this.game.deps.transit.bodyState(s.spec, id, s.t, this.body);
      nearest = Math.min(nearest, Math.hypot(s.x - b.x, s.y - b.y) - b.radius - SHIP_RADIUS_SU);
    }
    return Math.min(1, Math.max(0, 1 - nearest / TUNING.dangerRange));
  }
}
