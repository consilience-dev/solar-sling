import { registerBodyView } from '../registry';
import { createNeutronStarView } from './neutronStarView';

registerBodyView('neutronStar', createNeutronStarView);

export { createNeutronStarView, type NeutronStarView } from './neutronStarView';
