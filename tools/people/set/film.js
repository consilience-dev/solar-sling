/** Where the camera is, by the second. Places are in centimetres; `him` means beside where he is just then. */
const D = 47;
const TUNING = {
  /** His way is smoothed over this long (s), so that the camera does not bob with his steps. */
  calm: 0.35,
  hand: 1.1,
  shake: 7,
};
/**
 * `from` and `to` are the camera at the start and end of a cut, `at` and `on` what it looks at. With `him`, z counts from
 * him. `near` asks for the lights and the shadow of a close picture.
 */
export const CUTS = [
  // He runs at an open door. Behind it is a bright room, and her window.
  {
    t: 0,
    him: true,
    from: [62, 128, -640],
    to: [48, 122, -560],
    at: [0, 120, 0],
    on: [0, 118, 0],
    fov: 17,
  },
  // From the far side of that room: the wall goes, everything flies out, the doors slam.
  {
    t: 1.24,
    from: [176, 158, 572],
    to: [168, 150, 560],
    at: [-62, 118, 60],
    on: [-52, 124, 60],
    fov: 62,
  },
  // The shut door comes at us.
  {
    t: 3.02,
    him: true,
    from: [70, 118, -330],
    to: [82, 136, -235],
    at: [-4, 146, 330],
    on: [0, 158, 330],
    fov: 40,
  },
  // From inside the airless room: he hits the glass, and nothing of it is heard there.
  {
    t: 5.05,
    from: [-128, 168, 330],
    to: [-112, 164, 300],
    at: [2, 146, D],
    on: [2, 150, D],
    fov: 36,
  },
  // Over his shoulder: the sign, the hole where the wall was, her window.
  {
    t: 7.05,
    from: [54, 173, -78],
    to: [46, 172, -62],
    at: [-4, 166, 60],
    on: [-6, 165, 60],
    fov: 52,
  },
  // Beside him at the glass, his fists in the picture: there is no wall left over there, only stars.
  {
    t: 9.2,
    from: [40, 168, -14],
    to: [36, 166, -4],
    at: [-78, 150, 380],
    on: [-88, 150, 380],
    fov: 54,
  },
  {
    t: 12.1,
    near: true,
    from: [34, 160, 152],
    to: [24, 158, 128],
    at: [1, 155, 18],
    on: [1, 156, 18],
    fov: 28,
  },
  // From outside, through the hole: him behind his window, then the emptiness, then her window.
  {
    t: 21.4,
    from: [-610, 200, 590],
    to: [-610, 200, 150],
    at: [20, 146, 60],
    on: [20, 146, 610],
    fov: 38,
  },
  {
    t: 25.45,
    near: true,
    from: [-30, 158, 124],
    to: [-24, 157, 112],
    at: [1, 156, 18],
    on: [1, 156, 18],
    fov: 27,
  },
  // What he sees.
  {
    t: 28.0,
    from: [8, 159, 14],
    to: [4, 159, 26],
    at: [-26, 148, 600],
    on: [-20, 148, 600],
    fov: 40,
  },
  {
    t: 31.9,
    near: true,
    from: [22, 158, 110],
    to: [17, 157, 92],
    at: [1, 155, 18],
    on: [1, 156, 18],
    fov: 27,
  },
  // He has to go.
  {
    t: 38.25,
    from: [-128, 150, -168],
    to: [-122, 146, -196],
    at: [14, 138, 40],
    on: [6, 130, 0],
    fov: 44,
  },
  {
    t: 40.62,
    him: true,
    from: [66, 122, -330],
    to: [58, 116, -430],
    at: [0, 128, 60],
    on: [0, 126, 60],
    fov: 40,
  },
  {
    t: 47,
    him: true,
    near: true,
    from: [-34, 158, -118],
    to: [-24, 158, -96],
    at: [0, 154, 0],
    on: [0, 155, 0],
    fov: 32,
  },
  {
    t: 54,
    him: true,
    from: [-58, 142, 360],
    to: [-46, 136, 470],
    at: [0, 128, -120],
    on: [0, 126, -160],
    fov: 40,
  },
  {
    t: 59.2,
    him: true,
    near: true,
    from: [26, 158, -108],
    to: [16, 157, -82],
    at: [0, 155, 0],
    on: [0, 155, 0],
    fov: 30,
  },
];
const smooth = (x) => {
  const q = Math.min(1, Math.max(0, x));
  return q * q * (3 - 2 * q);
};

/** `where(t)` gives his place. Returns shot(t): { eye, aim, fov, near, cut }. */
export function film(where, end) {
  const z = (t) => {
    let sum = 0;
    const n = 9;
    for (let i = 0; i < n; i++)
      sum += where(Math.max(0, t + TUNING.calm * ((2 * i) / (n - 1) - 1)))[2];
    return sum / n;
  };
  return (t, shake = 0) => {
    const cut = Math.max(
      0,
      CUTS.findLastIndex((c) => t >= c.t),
    );
    const c = CUTS[cut];
    const till = CUTS[cut + 1]?.t ?? end;
    const s = smooth((t - c.t) / (till - c.t)) * 0.6 + ((t - c.t) / (till - c.t)) * 0.4;
    const base = c.him ? z(t) : 0;
    const mix = (a, b) => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * s + (i === 2 ? base : 0));
    const [eye, aim] = [mix(c.from, c.to), mix(c.at, c.on)];
    const far = Math.hypot(...[0, 1, 2].map((i) => eye[i] - aim[i])) / 100;
    const n = (f, q) => Math.sin(t * f + q) * 0.6 + Math.sin(t * f * 2.3 + q * 1.7) * 0.4;
    const outside = eye[0] < -400;
    const jolt = outside ? 0 : shake * TUNING.shake;
    const hand = TUNING.hand * Math.min(2, far) * (c.near ? 0.35 : 0.6);
    eye[0] += hand * n(1.1, 1) + jolt * 0.4 * Math.sin(t * 83);
    eye[1] += hand * n(0.9, 3) + jolt * 0.4 * Math.sin(t * 97 + 1);
    // Behind the shut door the camera must not come through it.
    if (c.him && t < 6) eye[2] = Math.min(eye[2], D - 60);
    return { eye, aim, fov: c.fov, near: !!c.near, cut, roll: shake * 0.02 * Math.sin(t * 71) };
  };
}
