import { bodies } from '@/sim';

/** The shape of a drawn-out star is in `sim/bodies`, since a ship hits what its pilot sees. */
export const { shapeOf, sumAt, surfaceTo } = bodies;
export type Shape = bodies.Shape;
