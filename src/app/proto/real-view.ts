import { defaultQuality } from '@/render/core/quality';
import { openFlight } from '@/render/momentum';
import { HULL } from './adapter';
import type { FlightView } from './view';

const TUNING = {
  /**
   * A MacBook's screen has two device pixels per CSS pixel. Drawing all of them costs four times the work of
   * one; one and a half is hard to tell from two in motion. The renderer lowers it further by itself when
   * frames run slow.
   */
  pixelRatio: 1.5,
  quality: 'high',
} as const;

/** The game's own renderer with the momentum flight in it, behind the page's idea of a picture. */
export async function openRealView(host: HTMLElement): Promise<FlightView> {
  const canvas = document.createElement('canvas');
  host.append(canvas);
  try {
    const { game, view } = await openFlight(canvas, defaultQuality(TUNING.quality));
    const resize = (): void => {
      const ratio = Math.min(window.devicePixelRatio || 1, TUNING.pixelRatio);
      game.resize(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight), ratio);
    };
    resize();
    return {
      load: (leg) => view.load(leg, HULL),
      update(prev, curr, frame, events) {
        view.update(prev, curr, frame, events);
        game.render(frame);
      },
      setCamera: (mode) => view.setCamera(mode),
      cameraRight: () => view.cameraAxes().right,
      cameraUp: () => view.cameraAxes().up,
      resize,
    };
  } catch (error) {
    canvas.remove();
    throw error;
  }
}
