import type { CruiseLayerFactory } from '../layers';
import { createPose, interpolatePose } from '../pose';
import { createCruiseSky } from './sky';

/** Mounts the sky in the Cruise view: `registerCruiseLayer(cruiseSkyLayer)`. */
export const cruiseSkyLayer: CruiseLayerFactory = (leg, ctx) => {
  const sky = createCruiseSky(leg.backdrop, ctx);
  const pose = createPose();
  return {
    object: sky.object,
    replaces: ['sky', 'stars'],
    update(prev, curr, frame) {
      sky.update(frame, interpolatePose(prev, curr, frame.alpha, pose).progress);
    },
    get restSky() {
      return sky.cubeMap;
    },
    contextRestored: sky.contextRestored,
    dispose: sky.dispose,
  };
};
