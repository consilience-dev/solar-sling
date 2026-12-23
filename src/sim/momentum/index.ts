/**
 * A front for the page, the view, the generators and the ghosts, with the names of the prototype. What is behind it
 * lives in `sim/flight`, `sim/map` and `sim/modes/ring-race`. Nothing new goes in here.
 */

export {
  fieldAt,
  flowAt,
  type Gas,
  gasAt,
  type PathPoint,
  type PlateSpot,
  predictPath,
  spotOn,
  thicknessAt,
} from '../map/index';
export { makeLeg } from './course';
export * from './pilots';
export * from './step';
export * from './types';
