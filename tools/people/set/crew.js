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
import { DROPS } from '../crew/move/casts.js';
import { make } from '../crew/move/index.js';
import { STAND } from '../crew/move/stand.js';
import { things } from '../crew/move/things.js';
import { placed, remembered, secondIn, standing } from './stands.js';
import { stuff } from './stuff.js';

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
  'nils',
  'leo',
];
/** Where a person's own bones begin among Human Lab's pose numbers. */
const OWN = 136;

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
  // His pose, his place and what he looks at ask for the same moment, three times in every picture.
  const moved = remembered((second, name) => movers.at(second, name, ['him'])[0]);
  function him(second, cast, p) {
    const o = moved(secondIn(second, cast), placed(cast).name);
    if (o) p.set(o.p.subarray(0, OWN));
    return standing(o, second, cast);
  }
  // What they drop: worked out from the time alone, drawn in one go for each kind.
  const dropped = stuff(gfx);
  others.group.add(dropped.group);
  function play(second, cast) {
    const c = placed(cast);
    others.play(second, c);
    dropped.play(things(DROPS[c.name], second - (c.from ?? 0)), c);
  }
  return {
    group: others.group,
    him,
    figures: others.figures,
    bones: others.bones,
    play,
  };
}
