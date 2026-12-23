import type { CruiseState, LegSpec, SystemSpec, TransitState } from '@/contracts';
import { DEFAULT_BALANCE } from '@/contracts';
import { cruise as flights, transit as stages } from '@/sim';
import type { RenderContext } from './core/types';
import type { ViewHost } from './core/views';
import type { Rehearsal } from './core/warmup';
import { createCruiseView } from './cruise';
import { BAKE_TIERS } from './cruise/sky/bake';
import { defaultPostParams } from './post/params';
import { createTransitView } from './transit';
import { transitions } from './transitions';

const TUNING = {
  aspect: 16 / 9,
  /** Entry speed of the made-up ship. It is never drawn on screen. */
  w: 0.7,
  /** The sky bakes one strip per frame: the preview, then the start and the end of the leg. */
  cubeFaces: 6,
  extraFrames: 2,
};

const { ship, run } = DEFAULT_BALANCE;
const hostFor = (ctx: RenderContext, modeBlend: number): ViewHost => ({
  ctx,
  post: defaultPostParams(),
  modeBlend,
  aspect: TUNING.aspect,
});

/** A flight that nobody sees, so that the shaders of `leg` are ready before it is flown. */
export function rehearseFlight(leg: LegSpec, ctx: RenderContext): Rehearsal {
  const view = createCruiseView(hostFor(ctx, 1));
  const start = { bearing: 0, w: TUNING.w, targetNode: leg.destinations[0]!.nodeId };
  const s: CruiseState = flights.cruiseSim.create(leg, start, ship, run.start, DEFAULT_BALANCE);
  return {
    scene: view.scene,
    camera: view.camera,
    play() {
      loadNow(view.load(leg));
      const strips = TUNING.cubeFaces * (1 + 2 * BAKE_TIERS[ctx.quality.tier].bands);
      const frame = { alpha: 1, dt: 0, time: 0 };
      for (let i = 0; i < strips + TUNING.extraFrames; i++) view.update(s, s, frame, []);
      view.prepare?.(frame);
      // The switch between the two views draws a few things of its own.
      for (const quad of transitions.craft.quads) ctx.renderer.render(quad, view.camera);
    },
    dispose: () => view.dispose(),
  };
}

/** The same for a star system. */
export function rehearseSystem(spec: SystemSpec, ctx: RenderContext): Rehearsal {
  const view = createTransitView(hostFor(ctx, 0));
  const entry = { lane: 0, w: TUNING.w };
  const s: TransitState = stages.transitSim.create(spec, entry, ship, run.start, DEFAULT_BALANCE);
  return {
    scene: view.scene,
    camera: view.camera,
    play() {
      loadNow(view.load(spec));
      const frame = { alpha: 1, dt: 0, time: 0 };
      view.update(s, s, frame, [], null, new Float32Array(0), 0);
      view.prepare?.(frame);
    },
    dispose: () => view.dispose(),
  };
}

/** Both views load within the call. A failure shows itself again when the stage is really played. */
function loadNow(loading: Promise<void>): void {
  loading.catch(() => {});
}
