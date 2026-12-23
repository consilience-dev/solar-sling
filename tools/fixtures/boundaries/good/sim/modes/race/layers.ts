import { sin } from '@/core/dmath';
import { stepShip } from '../../flight/index';
import { flyMap } from '../../map/index';
import { local } from './local';

export const all = [sin, stepShip, flyMap, local];
