/**
 * Everybody else in the hallway, and his own run, worked out live (joined/crew/move). The crowd is drawn by joined/crew/light.js:
 * one mesh for each person, bent by the graphics chip.
 *
 *   const others = await crew(gfx, s.lab, path);
 *   others.play(second, { name: 'against', x, z, from });   // or 'none'
 *   others.him(second, cast, p);                            // his own pose in that cast: writes `p`, returns [x, y, z, turn]
 */
import { people } from '../crew/light.js';
import BODIES from '../crew/move/bodies-data.js';
import { make } from '../crew/move/index.js';
import { STAND } from '../crew/move/stand.js';

/** Everybody in the casts that the film uses. */
const NAMES = [
  'ada',
  'ben',
  'cho',
  'dina',
  'eli',
  'fay',
  'gus',
  'ida',
  'jon',
  'engineer',
  'mia',
  'pit',
];
/** Where a person's own bones begin among Human Lab's pose numbers. */
const OWN = 136;
const placed = (cast) => (typeof cast === 'string' ? { name: cast } : (cast ?? { name: 'none' }));

export async function crew(gfx, lab, path, base = new URL('../crew/', import.meta.url).href) {
  const { THREE, T } = gfx;
  const { rig, p: pose } = lab.human;
  const Rig = rig.constructor;
  const data = rig.d;
  const others = await people({ THREE, T, base, Rig, data, names: NAMES });
  if (others.missing.length) console.warn(`Not in the crowd: ${others.missing.join(', ')}`);
  const spare = new Float32Array(pose.length);
  path.at(0, spare);
  const movers = make({
    Rig,
    data,
    stand: STAND,
    bodies: { ...BODIES, him: { ...BODIES.him, own: Array.from(spare.slice(OWN)) } },
  });
  function him(second, cast, p) {
    const { name, x = 0, z = 0, from = 0 } = placed(cast);
    const [o] = movers.at(second - from, name, ['him']);
    p.set(o.p.subarray(0, OWN));
    return [o.x + x, o.y, o.z + z, o.yaw];
  }
  return {
    group: others.group,
    him,
    figures: others.figures,
    play: (second, cast) => others.play(second, placed(cast)),
  };
}
