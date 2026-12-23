import type { CruiseBackdrop, LegDestination } from '@/contracts';
import type { CruiseLayerFactory } from '../layers';
import { createPose, interpolatePose } from '../pose';
import type { SkyPlace } from './place';
import { createCruiseSky } from './sky';

// Fields of the accepted contract change SKY-1. Drop these two types when it is in src/contracts.
type WithPlaceFrom = CruiseBackdrop & { placeFrom?: SkyPlace };
type WithPlace = LegDestination & { place?: SkyPlace };

/** Mounts the sky in the Cruise view: `registerCruiseLayer(cruiseSkyLayer)`. */
export const cruiseSkyLayer: CruiseLayerFactory = (leg, ctx) => {
  const sky = createCruiseSky(leg.backdrop, ctx, (leg.backdrop as WithPlaceFrom).placeFrom);
  const pose = createPose();
  let target: number | null = null;
  return {
    object: sky.object,
    replaces: ['sky', 'stars'],
    update(prev, curr, frame) {
      if (curr.targetNode !== target) {
        target = curr.targetNode;
        const goal = leg.destinations.find((d) => d.nodeId === target) as WithPlace | undefined;
        if (goal?.place) sky.headFor(goal.place);
      }
      sky.update(frame, interpolatePose(prev, curr, frame.alpha, pose).progress);
    },
    contextRestored: sky.contextRestored,
    dispose: sky.dispose,
  };
};
