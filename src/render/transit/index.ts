import { registerTransitView } from '../core/views';
import { createTransitView } from './view';

export {
  createTransitLayers,
  LAYER_Z,
  registerTransitLayer,
  type TransitLayer,
  type TransitLayerFactory,
} from './layers';
export { createTransitView };

// The hazard layer registers itself when it is imported. Found by pattern because it merges separately.
import.meta.glob('./hazards/index.ts', { eager: true });

registerTransitView(createTransitView);
