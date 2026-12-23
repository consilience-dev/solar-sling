import { defaultQuality } from '@/render/core/quality';
import { openFlight } from '@/render/momentum';
import { HULL } from './adapter';
import type { Picture } from './tune';
import type { FlightView } from './view';

const TUNING = {
  /**
   * A MacBook's screen has two device pixels per CSS pixel. Drawing all of them costs four times the work of
   * one; one and a half is hard to tell from two in motion. The renderer lowers it further by itself when
   * frames run slow.
   */
  pixelRatio: { high: 1.5, medium: 1 },
} as const;

/** The game's own renderer with the momentum flight in it, behind the page's idea of a picture. */
export async function openRealView(host: HTMLElement, start: Picture): Promise<FlightView> {
  const canvas = document.createElement('canvas');
  host.append(canvas);
  try {
    const { game, view } = await openFlight(canvas, defaultQuality(start));
    let picture = start;
    const resize = (): void => {
      const ratio = Math.min(window.devicePixelRatio || 1, TUNING.pixelRatio[picture]);
      game.resize(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight), ratio);
    };
    resize();
    return {
      load: (leg) => view.load(leg, HULL),
      update(prev, curr, frame, events) {
        view.update(prev, curr, frame, events);
        game.render(frame);
      },
      setPicture(next) {
        if (next === picture) return;
        picture = next;
        game.setQuality(defaultQuality(next));
        resize();
      },
      setShips: (ships) => view.setShips(ships),
      setCamera: (mode) => view.setCamera(mode),
      setLock: (ring) => view.setLock(ring),
      look: (x, y) => view.look(x, y),
      setCameraValues: (values) => view.setCameraValues(values),
      setRoofRules: (rules) => view.setRoofRules(rules),
      setFreeLooks: (looks) => view.setFreeLooks(looks),
      setEdgeRush: (on) => view.setEdgeRush(on),
      cameraRight: () => view.cameraAxes().right,
      cameraUp: () => view.cameraAxes().up,
      buoysPassed: () => view.buoysPassed(),
      buoyStep: () => view.buoyStep(),
      buoySide: () => view.buoySide(),
      setDriftWarning: (on) => view.setDriftWarning(on),
      jump: () => view.jump(),
      rockAhead: () => view.rockAhead(),
      resize,
    };
  } catch (error) {
    canvas.remove();
    throw error;
  }
}
