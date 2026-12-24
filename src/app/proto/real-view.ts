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
    const gl = canvas.getContext('webgl2');
    /** One for each frame that was handed over, the oldest first. */
    const fences: WebGLSync[] = [];
    const clearFences = (): void => {
      while (gl && fences[0] && gl.getSyncParameter(fences[0], gl.SYNC_STATUS) !== gl.UNSIGNALED)
        gl.deleteSync(fences.shift()!);
    };
    const resize = (): void => {
      const ratio = Math.min(window.devicePixelRatio || 1, TUNING.pixelRatio[picture]);
      game.resize(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight), ratio);
    };
    resize();
    return {
      load: (leg) => view.load(leg, HULL),
      update(prev, curr, frame, events) {
        view.update(prev, curr, frame, events);
        clearFences();
        game.render(frame);
        const fence = gl?.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (fence) fences.push(fence);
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
      setWorldIsDown: (on) => view.setWorldIsDown(on),
      setWheels: (on) => view.setWheels(on),
      setPushMark: (on) => view.setPushMark(on),
      setLightWorth: (saves) => view.setLightWorth(saves),
      setEdgeRush: (on) => view.setEdgeRush(on),
      cameraRight: () => view.cameraAxes().right,
      cameraUp: () => view.cameraAxes().up,
      buoysPassed: () => view.buoysPassed(),
      buoyStep: () => view.buoyStep(),
      buoySide: () => view.buoySide(),
      setApproach: (state) => view.setApproach(state),
      setGuide: (on) => view.setGuide(on),
      setLanding: (landing) => view.setLanding(landing),
      setDriftWarning: (on) => view.setDriftWarning(on),
      framesBehind() {
        clearFences();
        return fences.length;
      },
      setAhead: (taken) => view.setAhead(taken),
      jump: () => view.jump(),
      rockAhead: () => view.rockAhead(),
      resize,
    };
  } catch (error) {
    canvas.remove();
    throw error;
  }
}
