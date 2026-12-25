import type { CruiseLayerFactory } from '../layers';
import { createPose, interpolatePose } from '../pose';
import { createCruiseSky } from './sky';

/** Mounts the sky in the Cruise view: `registerCruiseLayer(cruiseSkyLayer)`. */
export const cruiseSkyLayer: CruiseLayerFactory = (leg, ctx, camera) => {
  const sky = createCruiseSky(leg.backdrop, ctx, leg.backdrop.placeFrom);
  const pose = createPose();
  let target: number | null = null;
  let isUpdated = false;
  return {
    object: sky.object,
    replaces: ['sky', 'stars'],
    update(prev, curr, frame) {
      isUpdated = true;
      if (curr.targetNode !== target) {
        target = curr.targetNode;
        const goal = leg.destinations.find((d) => d.nodeId === target);
        if (goal?.place) sky.headFor(goal.place);
      }
      sky.update(frame, interpolatePose(prev, curr, frame.alpha, pose).progress);
    },
    // The next system of a run is prepared on the way there. Its sky is not updated yet, but it is painted.
    prepare() {
      sky.want();
      if (isUpdated) sky.prepare(camera);
      isUpdated = false;
    },
    get restSky() {
      return sky.cubeMap;
    },
    contextRestored: sky.contextRestored,
    dispose: sky.dispose,
  };
};
