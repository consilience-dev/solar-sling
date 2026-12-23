import { registerCruiseView } from '../core/views';
import { createCruiseView } from './view';

export {
  type CruiseBuiltin,
  type CruiseLayer,
  type CruiseLayerFactory,
  registerCruiseLayer,
} from './layers';
export { type CruiseGameView, createCruiseView } from './view';

registerCruiseView(createCruiseView);
