/**
 * The pictures go from one part of the engine to another, or on within one. A shot without him hides him, and a part does
 * not know what came before it, so he is there again when a part begins; a part that wants him gone hides him itself.
 * Returns `to`. `from` and `to` may be null: then play.js draws, and it shows or hides him in every picture.
 */
export function change(from, to, { s, human }) {
  if (from && from !== to) from.leave();
  if (to) {
    s.rest();
    human.group.visible = true;
  }
  return to;
}

/**
 * Lets the part `next` get him ready for its shot `id`, `left` seconds before the cut. `shown` is true while a shot without
 * him is still in the picture: that one wants the hallway as it was.
 */
export function early(next, id, left, shown) {
  if (!next.ahead) return;
  next.ahead(id, left);
  if (shown) next.leave();
}
