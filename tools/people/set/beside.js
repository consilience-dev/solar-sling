/** Seen from the hall, his glass mirrors no scrap over his face: where that is, how wide (cm), and his pane. */
export const HIS = { at: [0, 158, 15], wide: 38, pane: 47 };

/** How far from his face a mirrored thing lies in the picture: 1 is the edge of his face. */
export function besideFace(p, eye) {
  const { at, wide, pane } = HIS;
  // The mirrored thing stands as far behind the pane as the real one stands before it.
  const deep = (eye.z - at[2]) / (eye.z - (2 * pane - p.z));
  const x = eye.x + (p.x - eye.x) * deep - at[0];
  const y = eye.y + (p.y - eye.y) * deep - at[1];
  return Math.sqrt(x * x + y * y) / wide;
}
