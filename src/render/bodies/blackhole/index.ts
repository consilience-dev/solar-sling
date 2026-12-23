import { registerBodyView } from '../registry';
import { createBlackHoleView } from './view';

export type { BlackHoleView, LensKind } from './view';
export { createBlackHoleView };

registerBodyView('blackHole', createBlackHoleView);
