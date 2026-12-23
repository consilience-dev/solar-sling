// Rogue planets and brown dwarfs use the shared body views, which register on import.
import '../bodies/planet';
import '../bodies/star';
import { registerCruiseView } from '../core/views';
import { registerCruiseLayer } from './layers';
import { createNebulaLayer } from './nebula';
import { cruiseSkyLayer } from './sky/layer';
import { createCruiseView } from './view';

export {
  type CruiseBuiltin,
  type CruiseLayer,
  type CruiseLayerFactory,
  registerCruiseLayer,
} from './layers';
export { type CruiseGameView, createCruiseView } from './view';

registerCruiseView(createCruiseView);
registerCruiseLayer(createNebulaLayer);
registerCruiseLayer(cruiseSkyLayer);
