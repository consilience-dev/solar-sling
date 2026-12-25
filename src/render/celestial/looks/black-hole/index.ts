import { Color } from 'three';
import { createHole, HOLE_LOOKS, type HoleLook, lapOf } from '../../hole';
import { drawnHole } from '../../shared/drawn-hole';
import type { Look } from '../../types';

const TUNING = {
  /** Gas that is at least so hot at its inner edge has the colours of the game, K. Cooler gas is gold. */
  hot: 8000,
  /** Before the bright sky of the flight the middle of the gold gas has to be redder to look the same. */
  mid: new Color(1.4, 0.54, 0.17),
};

/**
 * One black hole, with or without gas, drawn by `celestial/hole`. How far its gas reaches is up to the picture, since
 * no ship is slowed by it. Its heat picks the colours.
 */
const look: Look = {
  make(ctx, [hole]) {
    const { body, position, axis } = hole!;
    const { disc } = body;
    const { horizon: radius } = drawnHole(hole!);
    const paint =
      disc &&
      (disc.kelvin >= TUNING.hot ? HOLE_LOOKS.color : { ...HOLE_LOOKS.gold, mid: TUNING.mid });
    const gas: HoleLook | null = paint ? { ...paint, jets: disc?.hasJets ? 1 : 0 } : null;
    return createHole(ctx, {
      ...{ look: gas, position, radius, axis, sky: 'game', lap: lapOf(radius) },
      level: ctx.quality.tier === 'low' ? 'light' : 'drawn',
    });
  },
};
export default look;
