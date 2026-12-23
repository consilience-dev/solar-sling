import { registerCruiseView, registerTransitView } from '../core/views';
import { createCruiseView } from '../cruise';
import { createTransitView } from '../transit';
import { Transitions } from './transitions';

export type { CinematicContext, CinematicKind } from './cinematics';
export type { SwoopKind, SwoopOptions } from './swoop';
export { type TransitionCue, Transitions } from './transitions';

/** The one the game uses. Importing this module puts it between the renderer and the two views. */
export const transitions = new Transitions();

registerTransitView((host) => transitions.craft.wrapStage(createTransitView, host));
registerCruiseView((host) => transitions.craft.wrapFlight(createCruiseView, host));
