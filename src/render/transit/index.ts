import { registerTransitView } from '../core/views';
import { createTransitView } from './view';

export {
  createTransitLayers,
  LAYER_Z,
  registerTransitLayer,
  type TransitLayer,
  type TransitLayerFactory,
} from './layers';
export type { StageView, StageViewer } from './view';
export { createTransitView };

// Body views and the hazard layer register themselves when imported. Found by pattern, so new ones only need a folder.
import.meta.glob('../bodies/*/index.ts', { eager: true });
import.meta.glob('./hazards/index.ts', { eager: true });

registerTransitView(createTransitView);
