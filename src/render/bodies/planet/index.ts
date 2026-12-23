import { registerBodyView } from '../registry';
import { createPlanetView } from './view';

registerBodyView('planet', createPlanetView);

export { randomPlanetVisual } from './presets';
export { createPlanetView, PLANET_CLASSES } from './view';
