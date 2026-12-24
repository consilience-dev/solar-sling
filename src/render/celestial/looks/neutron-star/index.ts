import { Color, Quaternion, Vector3 } from 'three';
import type { BodySpec } from '@/contracts';
import { createNeutronStarView } from '../../../bodies/neutronstar';
import type { Look } from '../../types';

const TUNING = {
  /** A pulsar turns far too quickly to watch and flashes that fast would hurt. It is shown between these, rad/s. */
  turn: [0.25, 0.7] as const,
  light: { color: new Color(0.6, 0.72, 1), most: 7 },
};

/** A pulsar or a magnetar, drawn by `render/bodies/neutronstar`. */
const look: Look = {
  make(ctx, [star]) {
    const { body, radius, position, axis, turn } = star!;
    const view = createNeutronStarView(
      { id: 0, radius } as BodySpec,
      {
        ...{ type: 'neutronStar', magnetar: body.look === 'magnetar', seed: body.seed ?? 1 },
        ...{ beams: body.beams !== undefined, beamHalfAngle: body.beams?.half ?? 0.1 },
      },
      ctx,
    );
    const [least, most] = TUNING.turn;
    const rate = Math.min(most, Math.max(least, Math.abs(turn)));
    const tilt = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), axis);
    return {
      object: view.object,
      update({ camera, time, dt }) {
        view.object.position.copy(position);
        view.object.quaternion.copy(tilt);
        view.object.updateMatrixWorld();
        view.setSpin((rate * time) % (2 * Math.PI));
        view.update({ time, dt, lights: [], camera, modeBlend: 1 }, radius);
      },
      lightOn(ship) {
        const { color, most: bright } = TUNING.light;
        const away = Math.max(1, ship.distanceTo(position) / radius);
        return [{ position, color, radius, intensity: bright / (away * away) }];
      },
      dispose: () => view.dispose(),
    };
  },
};
export default look;
