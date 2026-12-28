/**
 * Whether he begins anew when he is made ready for a cut to `t`, or goes on from where he already is on the way there.
 * `cut` is the cut he was last made ready for, `now` his own second. Two shots may begin at the same `t`, and the same cut
 * may come again when the film is played twice. After a shot without him his second is minus infinity: he was nowhere.
 */
export function begins({ cut, now }, t) {
  return cut !== t || now > t || !Number.isFinite(now);
}

/** How far before the cut he should be, `left` seconds before it: `before` when it was first asked for, at `lead`, 0 at the cut. */
export const behind = (left, lead, before) => before * Math.min(1, Math.max(0, left / lead));
