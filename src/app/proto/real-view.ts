import { defaultQuality } from '@/render/core/quality';
import { openFlight } from '@/render/momentum';
import { HULL } from './adapter';
import { showPictureSign } from './picture-sign';
import type { Picture } from './tune';
import type { FlightView } from './view';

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
      // The renderer knows how many of a fine display's pixels are worth their cost, and what the machine can do.
      const { clientWidth, clientHeight } = host;
      game.resize(Math.max(1, clientWidth), Math.max(1, clientHeight), devicePixelRatio || 1);
    };
    resize();
    showPictureSign(game);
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
      setHull: (build) => view.setHull(build),
      setEngines: (style) => view.setEngines(style),
      setGate: (build) => view.setGate(build),
      setPushMark: (on) => view.setPushMark(on),
      setPlain: (on) => view.setPlain(on),
      setWatch: (at) => view.setWatch(at),
      setPick: (what) => view.setPick(what),
      setLookStays: (on) => view.setLookStays(on),
      setHeat: (heat, isBurnt) => view.setHeat(heat, isBurnt),
      setEdgeRush: (on) => view.setEdgeRush(on),
      cameraRight: () => view.cameraAxes().right,
      cameraUp: () => view.cameraAxes().up,
      buoysPassed: () => view.buoysPassed(),
      buoyStep: () => view.buoyStep(),
      buoySide: () => view.buoySide(),
      setApproach: (state) => view.setApproach(state),
      setAim: (aim) => view.setAim(aim),
      setHeld: (way) => view.setHeld(way),
      setGroove: (sign) => view.setGroove(sign),
      setThrow: (ahead) => view.setThrow(ahead),
      flung: (by) => view.flung(by),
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
