import { defaultQuality } from '@/render/core/quality';
import { type CrossingMoment, type CrossingView, openCrossing } from '@/render/crossing';
import { showPictureSign } from '../proto/picture-sign';
import { openSketch } from './sketch';

/** What the page asks of a picture of the crossing. The real view and the sketch both answer to it. */
export interface CrossingPicture {
  /** Builds the sky of both ends. Again only for another distance. */
  load(lightYears: number): Promise<void>;
  /** The next frame starts a crossing. */
  restart(): void;
  /** Which of the two views is drawn, from the next frame on, also in the middle of a crossing. */
  setLook: CrossingView['setLook'];
  /** Another ship: one of the look studies, or null for the saucer of today. Before `load`. */
  setShip(shape: string | null): Promise<void>;
  /** Where the ship arrives beside the next star, as in the crossing's view. */
  arriveAt: CrossingView['arriveAt'];
  /** Draws one frame. `look` is the camera stick, right and pulled back positive, -1 to 1. */
  update(moment: CrossingMoment, look: readonly [number, number], dt: number): void;
  resize(): void;
}

async function openReal(host: HTMLElement): Promise<CrossingPicture> {
  const canvas = document.createElement('canvas');
  host.append(canvas);
  try {
    const { game, view } = await openCrossing(canvas, defaultQuality('high'));
    let time = 0;
    const resize = () =>
      game.resize(
        Math.max(1, host.clientWidth),
        Math.max(1, host.clientHeight),
        devicePixelRatio || 1,
      );
    resize();
    showPictureSign(game);
    return {
      load: (distance) => view.load({ distance }),
      restart: () => view.jump(),
      setLook: (look) => view.setLook(look),
      async setShip(shape) {
        const { SHAPES } = await import('@/render/ship/study/shapes');
        view.setHull(shape === null ? null : SHAPES[shape]!);
      },
      arriveAt: (mark, disc) => view.arriveAt(mark, disc),
      resize,
      update(moment, [x, y], dt) {
        time += dt;
        const frame = { alpha: 1, dt, time };
        view.look(x, y);
        view.update(moment, frame);
        game.render(frame);
      },
    };
  } catch (error) {
    canvas.remove();
    throw error;
  }
}

/** The real view, or a plain sketch in a browser that cannot draw it. */
export const openPicture = (host: HTMLElement): Promise<CrossingPicture> =>
  openReal(host).catch((error: unknown) => {
    console.warn('No WebGL 2, so the picture is a sketch', error);
    return openSketch(host);
  });
