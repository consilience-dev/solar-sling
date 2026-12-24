import { Color, Vector3 } from 'three';
import type { bodies } from '@/sim';
import { WORLD_LOOKS, World, type WorldLookId } from '../../../worlds';
import type { Look } from '../../types';

/** True to scale at every distance: a system keeps its shape. */
const REACH = { exact: 0, double: 1, power: 0 };
const TUNING = {
  sun: new Color(1.95, 1.78, 1.56),
  way: new Vector3(-0.45, 0.68, 0.57).normalize(),
};

const lookOf = ({ look }: bodies.Body) =>
  WORLD_LOOKS[look && look in WORLD_LOOKS ? (look as WorldLookId) : 'moon'];

/** A planet or a moon, drawn by `render/worlds` and lit by the brightest thing of its system. */
const look: Look = {
  make(ctx, [planet, sun]) {
    const { body, radius, position, axis } = planet!;
    const world = new World(ctx, {
      ...{ position, radius, axis, reach: REACH },
      ...{ look: lookOf(body), seed: body.seed ?? 1 },
    });
    const way = new Vector3();
    return {
      object: world.object,
      update({ camera, time }) {
        if (sun) way.copy(sun.position).sub(position).normalize();
        else way.copy(TUNING.way);
        world.update({ camera, time, sun: way, sunColor: TUNING.sun });
      },
      lightOn: () => [],
      dispose: () => world.dispose(),
    };
  },
};
export default look;
