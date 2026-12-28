import { createStranger } from '../30b/stranger.js';
import { flight } from './flight.js';

/**
 * What others build into the inside engine. Each entry is `async ({ gfx, stage, human, home, s, canvas }) => part`, and a
 * part draws the pictures `ids` by itself:
 *   enter(id, { dur, state })   behind the cut, a few milliseconds
 *   draw(id, t, dt, cue)        sets everything for `t` seconds after the cut
 *   leave()                     puts back what it changed
 *   draws                       true when it also renders; otherwise the engine does that
 *   beside(id, t)               for every picture that no part draws: what it adds there
 *   warm(), resize(w, h, scale) if it needs them
 */
const TUNING = {
  /** Pictures that flight.js could draw too, but shots.js does. */
  ours: ['49', '50'],
  /** The cut on his temple opens in 50, and its blood has run down after so long (s). */
  bleeds: 2.5,
};

export const parts = [
  // His run back and the seat of his small ship.
  async ({ s }) => {
    const f = await flight(s);
    return {
      ...f,
      ids: f.ids.filter((id) => !TUNING.ours.includes(id)),
      /** The dust, the blood on his palm and the cut in the two pictures that shots.js draws. */
      beside(id, t) {
        f.marked(TUNING.ours.includes(id) ? id : null, t);
        f.wound(id === '50' ? Math.min(1, t / TUNING.bleeds) : 0, 0);
      },
    };
  },
  // The dead man in the gap. He has a stage of his own and draws his picture himself.
  async ({ gfx, stage, home }) => {
    const { THREE, T: TSL } = gfx;
    const man = await createStranger({ THREE, TSL, renderer: stage.renderer, base: `${home}30b/` });
    return {
      ...{ ids: ['30b'], draws: true, warm: man.warm, resize: man.resize },
      enter: (_id, info) => man.enter(info),
      draw: (_id, t, dt) => man.draw(t, dt),
      leave: () => man.sleep?.(),
    };
  },
];
