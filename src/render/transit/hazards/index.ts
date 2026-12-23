import { registerTransitLayer } from '../layers';
import { HazardLayer } from './layer';

/** Importing this file adds the hazards and force fields to every stage loaded afterwards. */
registerTransitLayer((spec, ctx) => new HazardLayer(spec, ctx));

export { HazardLayer };
