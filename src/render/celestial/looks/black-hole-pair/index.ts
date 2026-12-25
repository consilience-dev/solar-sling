import { HOLE_LOOKS, type HoleLook } from '../../hole';
import { createHolePair, type PairMember } from '../../hole/pair';
import { drawnHole } from '../../shared/drawn-hole';
import type { Look, Member } from '../../types';

/** So that the two can be told apart at a glance, the gas of the first has the colours of the game and the other's is gold. */
const LOOKS: readonly HoleLook[] = [HOLE_LOOKS.color, HOLE_LOOKS.gold];

/** Two black holes close enough that each is seen bent round the other, drawn by `celestial/hole/pair.ts`. */
const look: Look = {
  make(ctx, members, partners) {
    if (members.length !== 2 || !partners) throw new Error('a pair of holes is two');
    const pair = members.map((member: Member, i): PairMember => {
      const { body, position, axis } = member;
      const radius = drawnHole(member).horizon;
      return { look: body.disc ? LOOKS[i]! : null, radius, mass: body.mass, position, axis };
    }) as [PairMember, PairMember];
    const { middle, normal, apart, seconds } = partners;
    return createHolePair(ctx, {
      ...{ members: pair, middle, normal, apart, seconds },
      level: ctx.quality.tier === 'low' ? 'light' : 'drawn',
    });
  },
};
export default look;
