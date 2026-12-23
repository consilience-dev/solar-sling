import { registerBodyView } from '../registry';
import { createAsteroid } from './asteroid';

registerBodyView('asteroid', createAsteroid);

export { createFragmentBurst, type FragmentBurst } from './burst';
export { createRockField, type RockField } from './field';
