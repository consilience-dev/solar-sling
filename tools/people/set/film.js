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
  // He runs at an open door. Behind it is a bright hall, and far across it another door.
  {
    t: 0,
    him: true,
    from: [86, 140, -700],
    to: [66, 130, -610],
    at: [0, 132, 0],
    on: [0, 128, 0],
    fov: 19,
  },
  // From across the hall: the laser slices it open, everything is carried off, the doors slam.
  {
    t: 1.18,
    from: [215, 300, 1130],
    to: [205, 262, 1100],
    at: [-90, 190, 60],
    on: [-70, 190, 60],
    fov: 66,
  },
  // The shut door comes at us.
  {
    t: 3.02,
    him: true,
    from: [96, 128, -400],
    to: [92, 140, -250],
    at: [-6, 160, 330],
    on: [0, 164, 330],
    fov: 44,
  },
  // From out in the open hall: he hits the glass, and nothing of it is heard there.
  {
    t: 5.05,
    from: [-190, 196, 430],
    to: [-160, 184, 380],
    at: [4, 156, D],
    on: [4, 158, D],
    fov: 36,
  },
  // Over his shoulder: the notice in the glass, the floors cut open, her window.
  {
    t: 7.05,
    from: [66, 176, -96],
    to: [56, 174, -76],
    at: [-10, 172, 120],
    on: [-12, 171, 120],
    fov: 54,
  },
  // Further and further out: how high it is, and how small his window. There is no way across, on any floor.
  {
    t: 9.2,
    open: true,
    from: [-560, 300, 960],
    to: [-1180, 470, 1010],
    at: [60, 170, 500],
    on: [120, 190, 640],
    fov: 46,
  },
  {
    t: 12.1,
    near: true,
    from: [34, 162, 156],
    to: [24, 159, 130],
    at: [1, 155, 18],
    on: [1, 156, 18],
    fov: 28,
  },
  // Those who were in the hall. A drop of blood finds the face plate of the one who came for them.
  {
    t: 21.1,
    open: true,
    from: [-268, 309, 622],
    to: [-258, 307, 638],
    at: [-196, 303, 700],
    on: [-196, 304, 700],
    fov: 40,
  },
  // Down the whole length of the cut: his window on one side, hers on the other.
  {
    t: 23.75,
    open: true,
    from: [900, 440, 650],
    to: [720, 370, 680],
    at: [-260, 120, 700],
    on: [-260, 130, 700],
    fov: 58,
  },
  {
    t: 25.45,
    near: true,
    from: [-30, 160, 126],
    to: [-24, 158, 114],
    at: [1, 156, 18],
    on: [1, 156, 18],
    fov: 27,
  },
  // What he sees.
  {
    t: 28.0,
    from: [20, 172, 30],
    to: [14, 171, 38],
    at: [-10, 160, 1320],
    on: [-6, 158, 1320],
    fov: 21,
  },
  {
    t: 31.9,
    near: true,
    from: [22, 160, 112],
    to: [17, 158, 94],
    at: [1, 155, 18],
    on: [1, 156, 18],
    fov: 27,
  },
  // He has to go.
  {
    t: 38.25,
    from: [-168, 152, -190],
    to: [-160, 148, -224],
    at: [20, 146, 40],
    on: [8, 138, 0],
    fov: 46,
  },
  {
    t: 40.62,
    him: true,
    from: [96, 130, -360],
    to: [84, 122, -460],
    at: [0, 140, 60],
    on: [0, 136, 60],
    fov: 44,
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
    from: [-120, 190, 400],
    to: [-96, 170, 520],
    at: [0, 140, -120],
    on: [0, 136, -160],
    fov: 44,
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
    const outside = eye[2] > D + 40;
    const jolt = outside ? 0 : shake * TUNING.shake;
    const hand = TUNING.hand * Math.min(2, far) * (c.near ? 0.35 : 0.6);
    eye[0] += hand * n(1.1, 1) + jolt * 0.4 * Math.sin(t * 83);
    eye[1] += hand * n(0.9, 3) + jolt * 0.4 * Math.sin(t * 97 + 1);
    // Behind the shut door the camera must not come through it.
    if (c.him && t < 6) eye[2] = Math.min(eye[2], D - 60);
    return {
      eye,
      aim,
      fov: c.fov,
      near: !!c.near,
      open: !!c.open,
      cut,
      roll: shake * 0.02 * Math.sin(t * 71),
    };
  };
}
