import type { CruisePolicy, CruiseState, FrameInfo } from '@/contracts';
import { SHIP_RADIUS_CU } from '@/contracts';
import { run as runLogic } from '@/sim';
import { pushToast } from '@/ui';
import { cruiseHud } from '../hud';
import type { GameContext, Mode } from '../types';
import { Stage } from './stage';

const TUNING = {
  /** Distance to a surface, cu, at which danger starts to be heard. */
  dangerRange: 150,
};

/** The flight between two systems. */
export class CruiseMode implements Mode {
  private readonly stage: Stage;
  private prev: CruiseState | null = null;
  private curr: CruiseState | null = null;
  private pilot: CruisePolicy | null = null;
  private targetCam = false;

  constructor(private readonly game: GameContext) {
    this.stage = new Stage(game);
  }

  get state(): CruiseState | null {
    return this.curr;
  }

  /** True while the picture of this stage is not there yet. */
  get isLoading(): boolean {
    return this.curr !== null && this.stage.isLoading;
  }

  enter(): void {
    const { deps, session } = this.game;
    const { run, map } = session;
    const leg = deps.content.leg(map, run.nodeId);
    const balance = runLogic.stageBalance(run, map, session.balance);
    const { start, towed } = runLogic.beginCruise(run, map, balance, leg);
    this.stage.reset();
    if (run.status !== 'active') {
      // The tow ate the last of the snacks.
      this.game.followRun();
      return;
    }
    session.spec = null;
    this.curr = deps.cruise.create(leg, start, run.stats, run.res, balance);
    this.prev = deps.cruise.clone(this.curr);
    this.stage.load(deps.views.cruise.load(leg));
    deps.moves.depart();
    deps.input.devices.reset();
    session.progress?.takeOff();
    this.game.publish();
    if (towed) {
      const detail = `Hull ${run.res.hull}`;
      pushToast(deps.store, { kind: 'warning', text: 'Towed back on course', detail, tone: 'bad' });
    }
    deps.crew.say(towed ? 'towed' : 'cruiseStart');
  }

  tick(): void {
    const { deps, session } = this.game;
    const { curr, prev } = this;
    if (!curr || !prev) return;
    deps.cruise.copyInto(prev, curr);
    if (curr.outcome === null) {
      const input = deps.input.readCruise(curr, this.game.autoplay ? this.autopilot() : null);
      deps.coach.readCruise(curr);
      deps.cruise.step(curr, input);
      this.stage.forward(curr.events, curr.t);
      deps.coach.afterCruise(curr);
    } else if (this.stage.outro('cruise', curr.outcome)) {
      const result = deps.cruise.result(curr);
      runLogic.applyCruiseResult(session.run, session.map, result, session.balance);
      session.progress?.noteFlow(result.bestFlow);
      this.game.followRun();
    }
  }

  frame(frame: FrameInfo): void {
    const { deps, session } = this.game;
    const { curr, prev } = this;
    if (!curr || !prev) return;
    if (deps.input.devices.takeTargetCam()) {
      this.targetCam = !this.targetCam;
      deps.views.cruise.setTargetCam?.(this.targetCam);
    }
    this.stage.draw((events) => deps.views.cruise.update(prev, curr, frame, events));
    const hud = cruiseHud(session, curr, session.balance);
    deps.store.hud.value = hud;
    deps.crew.speed(hud.beta);
    deps.audio.setParams({
      beta: hud.beta,
      w: curr.w,
      tetherOmega: 0,
      tetherHeat: 0,
      heat: curr.heat,
      danger: danger(curr),
      hunger: Math.max(0, 1 - curr.res.snacks / curr.stats.maxSnacks),
      dwPreview: 0,
      flow: Number(curr.flowActive),
      pace: deps.loop.pace,
    });
  }

  exit(): void {
    this.prev = null;
    this.curr = null;
    this.pilot = null;
  }

  private autopilot(): CruisePolicy {
    if (!this.pilot) {
      this.pilot = this.game.deps.bots.cruise();
      this.pilot.reset(this.curr!);
    }
    return this.pilot;
  }
}

/** 0..1, how close the nearest solid thing ahead is. */
function danger(s: CruiseState): number {
  let nearest = Number.POSITIVE_INFINITY;
  s.leg.hazards.forEach((h, i) => {
    if (h.kind !== 'debris' && h.kind !== 'rogue') return;
    if (h.z < s.z || (h.kind === 'debris' && s.hazardFlag[i] !== 0)) return;
    const distance = Math.hypot(h.x - s.x, h.y - s.y, h.z - s.z) - h.radius - SHIP_RADIUS_CU;
    nearest = Math.min(nearest, distance);
  });
  return Math.min(1, Math.max(0, 1 - nearest / TUNING.dangerRange));
}
