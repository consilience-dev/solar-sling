import { registerBodyView } from '../registry';
import { createStation } from './station';

registerBodyView('station', createStation);

export { createStation } from './station';
