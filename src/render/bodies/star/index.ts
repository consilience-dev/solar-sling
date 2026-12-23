import { registerBodyView } from '../registry';
import { createStarView } from './starView';

registerBodyView('star', createStarView);

export { createStarView } from './starView';
export { starTint } from './tempColor';
