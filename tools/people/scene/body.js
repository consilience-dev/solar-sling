/**
 * What his body does in the scene at the sealed door, by the second. He faces +z and comes to rest at z = 0. The glass
 * stands `glass` in front of him (cm).
 */
export const TUNING = {
  running: 322,
  /** He sees the door, and slows down from here (s). */
  brakes: 4.95,
  leaves: 43.05,
  glass: 44,
  /** How far his fist draws back, and how long before the hit (cm, s). */
  back: 24,
  swing: 0.17,
  /** Forward bend for each cm nearer (radians), and how much of the shoulders' lift is used. */
  chest: 0.012,
  shrug: 0.55,
};
const G = TUNING.glass;
const flat = (x, y, z = G - 4) => ({
  ...{ at: [x, y - 12, z], hand: 'flat', palm: [0, 0, 1], fwd: [0, 1, 0.1] },
});
/** The side of the fist hits, thumb towards himself. */
const fist = (x, y, z = G - 5) => ({
  ...{ at: [x, y, z], hand: 'fist', palm: [-Math.sign(x), 0, 0.15], fwd: [0, 0.85, 0.5] },
});
const plead = (x, y, z) => ({
  at: [x, y, z],
  hand: 'open',
  palm: [0, 0.8, 0.5],
  fwd: [0, 0.25, 1],
});

/** Fist hits, read off the recording. */
export const HITS = [7.4, 7.72, 7.98, 8.3, 9.42, 9.72, 9.98, 10.24, 25.78, 26.55];

/**
 * Where each hand goes: his own left is on +x. No `at` lets the hand hang or swing. `rate` is how fast it gets there.
 */
export const HANDS = {
  l: [
    { t: 0 },
    { t: 5.55, ...flat(20, 146), rate: 14 },
    { t: 8.45, ...flat(50, 118), rate: 10 },
    { t: 9.25, ...fist(21, 130), rate: 14 },
    { t: 10.5, ...flat(19, 150), rate: 12 },
    { t: 11.5, ...flat(20, 126), rate: 2.2 },
    { t: 13.35, ...flat(18, 142), rate: 4 },
    { t: 16.95, ...flat(48, 120), rate: 9 },
    { t: 18.5, ...flat(24, 150), rate: 14 },
    { t: 19.9, ...plead(17, 128, 28), rate: 7 },
    { t: 21.6, ...flat(19, 136), rate: 3.5 },
    { t: 25.45, ...flat(24, 150), rate: 12 },
    { t: 29.6, ...flat(20, 122), rate: 1.6 },
    { t: 31.4, rate: 2 },
    { t: 38.9, ...flat(20, 142), rate: 5 },
    { t: 40.16, at: [15, 158, 24], hand: 'open', palm: [0, 0.2, 1], fwd: [-0.5, 0.8, 0], rate: 22 },
    { t: 41.1, ...flat(21, 144), rate: 8 },
    { t: 42.95, rate: 6 },
  ],
  r: [
    { t: 0 },
    { t: 5.6, ...flat(-20, 150), rate: 14 },
    { t: 7.05, ...fist(-21, 132), rate: 14 },
    { t: 8.45, ...flat(-50, 120), rate: 10 },
    { t: 9.2, ...fist(-21, 132), rate: 14 },
    { t: 10.5, ...flat(-19, 152), rate: 12 },
    { t: 11.6, ...flat(-20, 122), rate: 2.2 },
    { t: 13.2, ...flat(-17, 148), rate: 4 },
    // "I'll find a suit": back the way he came.
    {
      ...{ t: 15.35, at: [-44, 128, 8], hand: 'open', palm: [0.2, 0.3, 1], fwd: [-1, 0.2, -0.2] },
      rate: 8,
    },
    { t: 17.0, ...flat(-48, 124), rate: 9 },
    { t: 18.5, ...flat(-24, 154), rate: 14 },
    { t: 19.2, ...plead(-15, 134, 30), rate: 7 },
    { t: 21.7, ...flat(-17, 146), rate: 3.5 },
    { t: 25.3, ...fist(-21, 132), rate: 14 },
    { t: 28.3, ...flat(-15, 150), rate: 2.5 },
    { t: 40.16, at: [-15, 156, 26], hand: 'open', palm: [0, 0.2, 1], fwd: [0.5, 0.8, 0], rate: 22 },
    { t: 41.1, ...flat(-15, 150), rate: 8 },
    { t: 43.12, rate: 7 },
  ],
};

/**
 * How he carries himself. `fold` curls the back forward, `lean` tips it to his side, `turn` twists it, `up` lifts the
 * shoulders (radians). `hips` moves them (cm): to his left, up, towards the glass.
 */
export const STANCE = [
  { t: 0, fold: 0.06 },
  { t: 5.5, fold: -0.04, up: 0.12, hips: [0, -1, 4], ease: 0.35 },
  { t: 6.6, fold: 0.05, up: 0.08, hips: [0, -2, 6] },
  { t: 7.2, fold: 0.1, turn: 0.1, up: 0.12, hips: [-2, -4, 6] },
  { t: 8.45, fold: 0.16, up: 0.16, hips: [2, -8, -2], ease: 0.3 },
  { t: 9.25, fold: 0.12, up: 0.14, hips: [0, -4, 6], ease: 0.25 },
  { t: 10.45, fold: -0.02, up: 0.14, hips: [0, -2, 5], ease: 0.25 },
  // It goes out of him.
  { t: 11.5, fold: 0.28, up: -0.06, hips: [1, -7, 2], ease: 1.1 },
  { t: 13.25, fold: 0.05, up: 0.05, hips: [0, -1, 8], ease: 0.9 },
  { t: 14.4, fold: 0.08, lean: 0.03, up: 0.02, hips: [2, -1, 10], ease: 0.8 },
  { t: 15.35, fold: 0.04, turn: -0.2, up: 0.1, hips: [-3, -1, 3], ease: 0.4 },
  { t: 16.95, fold: 0.12, up: 0.12, hips: [0, -5, 4], ease: 0.4 },
  { t: 18.48, fold: 0.24, up: 0.24, turn: -0.08, hips: [0, -10, 0], ease: 0.18 },
  { t: 19.2, fold: 0.1, lean: 0.05, up: 0.1, hips: [1, -3, 8], ease: 0.5 },
  { t: 21.4, fold: 0.06, lean: 0.03, up: 0.02, hips: [2, -1, 8], ease: 0.9 },
  { t: 25.1, fold: -0.05, up: 0.18, hips: [0, 0, 2], ease: 0.4 },
  { t: 25.65, fold: 0.15, up: 0.18, turn: 0.08, hips: [0, -3, 10], ease: 0.2 },
  { t: 27.2, fold: 0.08, up: 0.12, hips: [0, -2, 8], ease: 0.5 },
  { t: 29.4, fold: 0.16, up: -0.03, lean: 0.04, hips: [2, -3, 8], ease: 1.4 },
  { t: 32, fold: 0.24, up: 0.05, hips: [1, -4, 8], ease: 0.8 },
  { t: 33.7, fold: 0.13, lean: 0.04, up: 0, hips: [1, -2, 11], ease: 0.7 },
  { t: 36.6, fold: 0.18, up: 0.02, hips: [0, -4, 9], ease: 0.7 },
  { t: 39.5, fold: 0.05, up: 0.1, hips: [0, -1, 9], ease: 0.2 },
  // The blast.
  { t: 40.18, fold: 0.5, lean: -0.08, turn: -0.25, up: 0.32, hips: [-6, -24, -9], ease: 0.14 },
  { t: 41.2, fold: 0.16, up: 0.12, hips: [0, -5, 6], ease: 0.7 },
  { t: 41.55, fold: 0.26, up: 0.18, hips: [0, -7, 8], ease: 0.3 },
  { t: 42.35, fold: 0.08, lean: 0.03, up: 0.03, hips: [0, -2, 11], ease: 0.5 },
  { t: 43.1, fold: 0.1, up: 0.08, ease: 0.4 },
  { t: 47.0, fold: 0.18, up: 0.14, ease: 0.3 },
  { t: 48.2, fold: 0.1, up: 0.05, ease: 0.6 },
  { t: 53.4, fold: 0.15, up: 0.08, ease: 0.8 },
  { t: 56.2, fold: 0.05, up: 0.02, ease: 0.6 },
  { t: 60, fold: 0.22, up: 0.14, ease: 0.8 },
  { t: 62.4, fold: 0.12, up: 0.04, ease: 0.8 },
];

const smooth = (x) => {
  const q = Math.min(1, Math.max(0, x));
  return q * q * (3 - 2 * q);
};
export function stance(t) {
  const out = { fold: 0, lean: 0, turn: 0, up: 0, hips: [0, 0, 0] };
  STANCE.forEach((s, i) => {
    const next = STANCE[i + 1];
    const w =
      (i ? smooth((t - s.t) / (s.ease ?? 0.4) + 0.5) : 1) *
      (next ? 1 - smooth((t - next.t) / (next.ease ?? 0.4) + 0.5) : 1);
    for (const k of ['fold', 'lean', 'turn', 'up']) out[k] += (s[k] ?? 0) * w;
    for (const k of [0, 1, 2]) out.hips[k] += (s.hips?.[k] ?? 0) * w;
  });
  // Towards the glass he goes with his chest, not with his belly.
  const near = Math.max(0, out.hips[2]);
  out.fold += near * TUNING.chest;
  out.hips[2] -= near * 0.7;
  out.up *= TUNING.shrug;
  return out;
}
/** What Human Lab's `motion.reach` wants for a hand, or null. */
export function reach(side, t) {
  const q = HANDS[side].findLast((h) => t >= h.t);
  if (!q?.at) return null;
  const pos = [...q.at];
  if (q.hand === 'fist')
    for (const hit of HITS) {
      // Right and left by turns when both are fists.
      const d = t - hit;
      if (d > -TUNING.swing && d < TUNING.swing)
        pos[2] -= TUNING.back * Math.sin(Math.PI * Math.min(1, Math.abs(d) / TUNING.swing)) ** 2;
    }
  return {
    pos,
    w: 1,
    palm: q.palm,
    fwd: q.fwd,
    hand: q.hand,
    rate: q.hand === 'fist' ? 40 : q.rate,
  };
}
