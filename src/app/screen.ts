import type { FrameInfo, GameMode, QualitySettings, RenderStats, TransitSimApi } from '@/contracts';
import { createRenderer, type PreparingRenderer } from '@/render/core';
import { viewFactories } from '@/render/core/views';
import { rehearseFlight, rehearseSystem } from '@/render/rehearse';
import { transitions } from '@/render/transitions';
import { flightLoadedOnce, type Rehearsals, systemLoadedOnce } from './ahead';
import { type CameraMoves, cameraMoves } from './camera-moves';
import { COLORS, createDebugCanvas } from './debug/canvas';
import { createDebugCruiseView } from './debug/cruise-view';
import { createDebugTransitView } from './debug/transit-view';
import { cruiseWithSpare, transitWithSpare } from './spare-view';
import type { GameDeps } from './types';

// Bodies and views register themselves when their module loads. A folder that does not exist yet is skipped.
import.meta.glob(
  ['../render/bodies/*/index.ts', '../render/{transit,cruise,transitions}/index.ts'],
  {
    eager: true,
  },
);

/** Everything on screen below the interface. */
export interface Screen {
  readonly views: GameDeps['views'];
  readonly moves: CameraMoves;
  readonly rehearsals: Rehearsals;
  resize(width: number, height: number, devicePixelRatio: number): void;
  setQuality(quality: QualitySettings): void;
  render(frame: FrameInfo, mode: GameMode): void;
  /** Null while only the plain views are in use. */
  stats(): RenderStats | null;
  dispose(): void;
}

/**
 * Uses the real WebGL view for each mode that has one, and the 2D debug view for the rest.
 * `debug` forces the debug views.
 */
export async function createScreen(
  canvas: HTMLCanvasElement,
  sim: TransitSimApi,
  quality: QualitySettings,
  debug: boolean,
  onError: (error: unknown) => void,
): Promise<Screen> {
  const has = viewFactories();
  const real = { transit: !debug && !!has.transit, cruise: !debug && !!has.cruise };
  let renderer: PreparingRenderer | null = null;
  if (real.transit || real.cruise) {
    renderer = createRenderer({ spreadLoading: true });
    try {
      await renderer.init(canvas, quality);
    } catch (error) {
      // No WebGL2: the debug views still make a playable game.
      onError(error);
      renderer = null;
    }
  }
  const flat = createDebugCanvas(canvas.nextElementSibling as HTMLElement);
  const plainTransit = () => createDebugTransitView(flat, sim);
  const plainCruise = () => createDebugCruiseView(flat);
  const giveUp = (mode: 'transit' | 'cruise') => (error: unknown) => {
    real[mode] = false;
    onError(error);
  };
  const views: Screen['views'] = {
    transit:
      renderer && real.transit
        ? systemLoadedOnce(transitWithSpare(renderer.transit, plainTransit, giveUp('transit')))
        : plainTransit(),
    cruise:
      renderer && real.cruise
        ? flightLoadedOnce(cruiseWithSpare(renderer.cruise, plainCruise, giveUp('cruise')))
        : plainCruise(),
  };
  const usesRenderer = (mode: GameMode): boolean => {
    if (!renderer) return false;
    return mode === 'cruise' ? real.cruise : real.transit;
  };

  return {
    views,
    moves: cameraMoves(transitions, () => renderer !== null && real.transit && real.cruise),
    rehearsals: {
      flight(leg) {
        if (real.cruise) renderer?.rehearse((ctx) => rehearseFlight(leg, ctx));
      },
      system(spec) {
        if (real.transit) renderer?.rehearse((ctx) => rehearseSystem(spec, ctx));
      },
      loadedSystem() {
        if (real.transit) renderer?.rehearseLoadedSystem();
      },
      step: () => renderer?.prepareAhead() ?? false,
      clear: () => renderer?.stopPreparing(),
    },
    resize(width, height, devicePixelRatio) {
      flat.resize(width, height, devicePixelRatio);
      flat.begin(COLORS.space);
      renderer?.resize(width, height, devicePixelRatio);
    },
    setQuality: (q) => renderer?.setQuality(q),
    render(frame, mode) {
      const isFilmed =
        mode === 'transit' || mode === 'finale' || mode === 'cruise' || mode === 'title';
      if (isFilmed) {
        flat.element.style.display = usesRenderer(mode) ? 'none' : 'block';
        renderer?.setMode(mode === 'title' ? 'transit' : mode);
      }
      if (renderer && flat.element.style.display === 'none') renderer.render(frame);
    },
    stats: () => renderer?.stats() ?? null,
    dispose() {
      views.transit.dispose();
      views.cruise.dispose();
      flat.element.remove();
      renderer?.dispose();
    },
  };
}
