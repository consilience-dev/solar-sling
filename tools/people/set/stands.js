/** Whom a shot has in it and where they stand: a name, or { name, x, z, from, slips, slows }. */
export const placed = (cast) =>
  typeof cast === 'string' ? { name: cast } : (cast ?? { name: 'none' });

/**
 * The second in his own movement. Once he has caught himself he goes on much more slowly: `slows` is { at (s), to (share) }.
 */
export function secondIn(second, cast) {
  const { from = 0, slows } = placed(cast);
  return (slows && second > slows.at ? slows.at + (second - slows.at) * slows.to : second) - from;
}

/**
 * Where he stands: [x, y, z, turn]. `o` is what his movement gives, or nothing: then he isn't in that cast at that second.
 * It happens in a picture without him, which still asks for his place with the cast of the picture before. When the ship
 * jumps, the floor goes away under him: `slips` is { at, takes (s), far (cm) }.
 */
export function standing(o, second, cast) {
  const { x = 0, z = 0, slips } = placed(cast);
  if (!o) return [x, 0, z, 0];
  const k = slips ? Math.min(1, Math.max(0, (second - slips.at) / slips.takes)) : 0;
  return [o.x + x + (slips?.far ?? 0) * k * k * (3 - 2 * k), o.y, o.z + z, o.yaw];
}

/** `work(second, name)`, worked out once for as long as the same moment of the same cast is asked for again. */
export function remembered(work) {
  let last = null;
  return (second, name) => {
    if (last?.second !== second || last.name !== name)
      last = { second, name, got: work(second, name) };
    return last.got;
  };
}

/**
 * How high a picture of a person must be (cm) and where its middle stands, so that the person is `tall` from hair to sole and
 * the soles are on the floor. `head` and `feet`: where both lie in the picture, as shares of its height from the top.
 */
export function onFloor(tall, head, feet) {
  const high = tall / (feet - head);
  return { high, middle: high * (feet - 0.5) };
}
