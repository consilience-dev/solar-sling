import { Color } from 'three';
import { HeavyHole, shadowAngle } from '../../../worlds';
import { drawnHole } from '../../shared/drawn-hole';
import type { Look } from '../../types';

const REACH = { exact: 0, double: 1, power: 0 };
const TUNING = {
  /** Light of the gas on a ship at its brightest, and how wide the dark disc then looks, rad. */
  glow: { color: new Color(1, 0.62, 0.32), most: 4, width: 0.8 },
};

/** One black hole, with or without gas, drawn by `render/worlds/hole.ts`. */
const look: Look = {
  make(ctx, [hole]) {
    const { body, position, axis } = hole!;
    const { horizon: radius, gas } = drawnHole(hole!);
    const { disc, spin, seed = 1 } = body;
    const view = new HeavyHole(ctx, {
      ...{ position, radius, seed, axis, reach: REACH, spin: spin?.share ?? 0 },
      gas,
      hasJets: disc?.hasJets ?? false,
    });
    return {
      object: view.object,
      update({ camera, time, dt }) {
        view.object.position.copy(position);
        view.update(camera, time, dt);
      },
      prepare: (layers, camera) => view.prepare(layers, camera),
      lightOn(ship) {
        if (!disc) return [];
        const { color, most, width } = TUNING.glow;
        const wide = 2 * shadowAngle(ship.distanceTo(position), radius, REACH);
        const share = Math.min(1, wide / width);
        return [{ position, color, radius, intensity: most * share * share }];
      },
      dispose: () => view.dispose(),
    };
  },
};
export default look;
