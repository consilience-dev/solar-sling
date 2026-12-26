import { EMOTIONS, expand } from './js/face.js';

/**
 * His eyes. Human Lab points both eyeballs straight at what he looks at, or inwards. In real people the eyeball itself
 * points a few degrees further out than the gaze, so straight ones read as cross-eyed.
 */
const TUNING = {
  /** How far each eyeball turns out (radians). */
  out: 0.075,
  /** At rest the upper lid covers the top of the iris, and the lower one touches its edge. */
  rest: { eyesClosed: 0.1, lidTightener: 0.1 },
  /** Light that passes the iris gathers on the side away from the lamp. */
  glow: 1.5,
  white: [0.56, 0.5, 0.455],
  size: 0.385,
};
/** Call once. Returns set({ out, lids, size }), each of which can be left out. */
export function eyes(human, { T }) {
  const { eu, face } = human;
  eu.scl.value.set(...TUNING.white);
  let out = TUNING.out;
  for (const e of human.eyes) {
    const pose = e.pose.bind(e);
    e.pose = (head, yaw, pitch, cam) => pose(head, yaw + e.side * out, pitch, cam);
    const own = e.mat.colorNode;
    const p = T.positionLocal.toVarying();
    e.mat.colorNode = T.Fn(() => {
      const c = own.toVar();
      const q = p.xy.div(eu.irisR);
      const r = q.length();
      const iris = T.smoothstep(1.02, 0.9, r)
        .mul(T.step(0, p.z))
        .mul(T.smoothstep(0.34, 0.5, r));
      const away = T.dot(q, T.vec2(0.55, -0.83)).mul(0.5).add(0.5);
      return T.vec4(c.rgb.mul(iris.mul(away.mul(away)).mul(TUNING.glow).add(1)), 1);
    })();
    e.mat.needsUpdate = true;
  }
  const rest = Object.keys(TUNING.rest);
  return (look = {}) => {
    out = look.out ?? TUNING.out;
    eu.irisR.value = look.size ?? TUNING.size;
    for (const k of rest) EMOTIONS.neutral.face[k] = look.lids ?? TUNING.rest[k];
    face.emoE.neutral.set(expand(EMOTIONS.neutral.face));
  };
}
