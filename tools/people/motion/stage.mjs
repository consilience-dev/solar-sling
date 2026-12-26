/**
 * What his body does in the scene at the sealed door, as recorded movements laid one after another, and what his hands
 * do on the door. Times are seconds of the scene. He faces +z, and the door stands at z = `door` (cm).
 */
export const LENGTH = 67.5;
export const TUNING = {
  door: 47,
  /** From one recording into the next (s). */
  blend: 0.3,
  /** Two steps of running (s), as the boots in the sound. */
  stride: 0.5,
  /** The first boot (s). */
  boot: 0.16,
  /** The blast in the sound (s). He ducks after it. */
  blast: 44.2,
};
const D = TUNING.door;

/**
 * `clip` plays from its second `from` at the scene's second `t`. `run` blends the cycles of several recorded runs.
 * `faces` is where he looks (radians) at its start; `travels` is where he goes.
 */
export const SEGMENTS = [
  { t: 0, run: true, travels: 0 },
  { t: 4.72, clip: '143_02', from: 0.04, rate: 2, travels: 0, blend: 0.2 },
  { t: 5.4, clip: '81_10', from: 1.15, faces: 0, blend: 0.45 },
  { t: 7.05, clip: '82_17', from: 5.3, faces: 0, blend: 0.5 },
  { t: 10.7, clip: '81_10', from: 3.4, faces: 0, blend: 0.8, rate: 0.28 },
  // A runner who brakes, turns round and runs back the way he came, from where he begins to turn. He stands here, so
  // until its second `still` he pushes himself off instead, at this speed (cm/s). `heads` is when it runs where he goes.
  {
    ...{ t: 39.93, clip: '139_12', from: 3.24, rate: 1.25, blend: 0.3, still: 3.9 },
    ...{ travels: Math.PI, heads: [4.25, 4.65], pushes: 150 },
  },
  { t: 41, run: true, travels: Math.PI, blend: 0.3 },
  // The blast behind him: a runner who ducks under something without stopping.
  { t: 44.35, clip: '127_29', from: 0.05, travels: Math.PI, blend: 0.2 },
  { t: 45.9, run: true, travels: Math.PI, blend: 0.25 },
];
/** While he is at the door he is held in front of it from, to (s). */
export const HELD = [5.5, 39.95];
/** How far from the door his hips have to stay before and after that (cm), eased in and out over that long (s). */
export const CLEAR = [
  { until: 5.45, by: 14, over: 0.5 },
  { from: 39.95, by: 24, over: 0.35 },
];
export const RUNS = ['143_01', '141_03'];
/** He runs for a life: every swing of his legs and arms goes this much further than in the recordings. */
export const DRIVE = { legs: 1.3, arms: 2 };
/**
 * The recorded runners keep their arms low and behind them. He pumps: his upper arm, which swings between `was`
 * (degrees, forward of straight down), swings between `now`, and his wrist stays this near to and far from his shoulder
 * (cm), so that his elbows stay bent, and `aside` of his middle, so that his hands do not cross his face.
 */
export const PUMP = { was: [-100, -14], now: [-76, 32], folds: [31, 40], aside: 15 };
/** At the door he stands on both feet, as in this recording between two of its seconds, there and back, and `nearer` (cm). */
export const STANDS = { clip: '19_08', from: 1.2, to: 9, over: 0.5, nearer: 12 };

/** The side of a fist on the door (s): which hands. */
export const HITS = [
  ...[7.4, 7.72, 7.98, 8.3].map((t) => ({ t, on: 'r' })),
  ...[9.42, 9.72, 9.98, 10.24].map((t) => ({ t, on: 'lr' })),
];
/** Before the hit his fist is this high over it and this far back from the door (cm), and it falls for this long (s). */
export const SWING = { up: 27, back: 21, falls: 0.1, rises: 0.17 };

const flat = (x, y) => ({
  pos: [x, y, D - 3],
  fwd: [x * 0.004, 1, 0.12],
  palm: [0, 0, 1],
  hand: 'flat',
});
const fist = (x, y) => ({
  ...{ pos: [x, y, D - 5], fwd: [-Math.sign(x) * 0.15, 0.95, 0.3], hand: 'fist' },
  palm: [-Math.sign(x), 0, 0.1],
});
/** Off the door: open to the side ("I'll find a suit"), and held up to her ("give me a minute"). */
const aside = (x, y, z) => ({
  ...{ pos: [x, y, z], fwd: [Math.sign(x) * 0.6, 0.2, 0.6], palm: [0, 0.75, 0.6], hand: 'open' },
});
const wait = (x, y, z) => ({ pos: [x, y, z], fwd: [0, 1, 0.15], palm: [0, 0, 1], hand: 'open' });
/** Where his hands are, his left on +x. `null` leaves the arm to the recording. */
export const HANDS = {
  l: [
    { t: 0, at: null },
    { t: 5.05, at: flat(23, 143), over: 0.33 },
    { t: 9.05, at: fist(19, 146) },
    { t: 10.5, at: flat(22, 145) },
    { t: 11.7, at: flat(23, 133), over: 1.2 },
    { t: 13.2, at: flat(21, 142), over: 0.7 },
    { t: 15.3, at: aside(41, 117, 22), over: 0.5 },
    { t: 16.95, at: flat(33, 137), over: 0.45 },
    { t: 19.1, at: flat(24, 141), over: 0.5 },
    { t: 25.4, at: flat(21, 151), over: 0.4 },
    { t: 28.2, at: flat(22, 143), over: 1.2 },
    { t: 39.95, at: null, over: 0.25 },
  ],
  r: [
    { t: 0, at: null },
    { t: 5, at: flat(-22, 147), over: 0.33 },
    { t: 7.05, at: fist(-20, 148) },
    { t: 8.6, at: flat(-23, 146) },
    { t: 9.05, at: fist(-19, 148) },
    { t: 10.5, at: flat(-22, 148) },
    { t: 11.8, at: flat(-23, 134), over: 1.2 },
    { t: 13.1, at: flat(-20, 147), over: 0.7 },
    { t: 17.0, at: flat(-34, 139), over: 0.45 },
    { t: 19.15, at: wait(-17, 146, 26), over: 0.4 },
    { t: 21.3, at: flat(-20, 147), over: 0.6 },
    { t: 25.45, at: flat(-19, 154), over: 0.4 },
    { t: 28, at: flat(-18, 149), over: 1.2 },
    // This one pushes him off.
    { t: 40.2, at: null, over: 0.25 },
  ],
};

/** On top of the recordings: `bow` rounds his back and `lean` tips all of him forward (radians), `sink` lowers his hips (cm), `upright` takes a bow out. */
export const CARRIAGE = [
  { t: 0, lean: 0.3 },
  // He runs into it with both hands: his weight goes on past his feet, and the door stops him.
  { t: 5.35, lean: 0.36, bow: 0.08, sink: 3, over: 0.5 },
  { t: 5.85, lean: 0.14, bow: 0.05, over: 0.55 },
  { t: 7, bow: 0.05, lean: 0.07 },
  { t: 11.6, bow: 0.2, sink: 3, lean: 0.1, over: 1.1 },
  { t: 13.2, bow: 0.04, lean: 0.08, over: 0.8 },
  { t: 15.4, bow: 0.02, lean: 0.03, over: 0.5 },
  // "I'll get this door open": he pushes.
  { t: 17.1, bow: 0.08, lean: 0.16, sink: 3, over: 0.5 },
  { t: 18.5, bow: 0.16, lean: 0.08, sink: 5, over: 0.2 },
  { t: 19.3, bow: 0.05, lean: 0.06, over: 0.6 },
  { t: 25.5, bow: 0.07, lean: 0.14, over: 0.35 },
  { t: 28, bow: 0.06, lean: 0.1, over: 1 },
  { t: 32, bow: 0.2, sink: 2, lean: 0.12, over: 0.9 },
  { t: 33.8, bow: 0.09, lean: 0.11, over: 0.8 },
  { t: 36.7, bow: 0.15, sink: 1, lean: 0.12, over: 0.8 },
  { t: 39.4, bow: 0.04, lean: 0.08, over: 0.4 },
  // The whole way back he leans into it.
  { t: 40.35, lean: 0.2, over: 0.4 },
  { t: 41.1, lean: 0.36, bow: 0.08, over: 0.6 },
  // He flinches from the blast without going all the way down.
  { t: 44.75, upright: 0.3, lean: 0.05, over: 0.35 },
  { t: 46, lean: 0.36, bow: 0.08, over: 0.5 },
];
/** What he looks at from `t` on: her window, ahead, or back over his shoulder. */
export const LOOKS = [
  { t: 0, at: 'ahead' },
  { t: 5.3, at: 'her' },
  { t: 8.75, at: 'lock' },
  { t: 9.3, at: 'her' },
  { t: 11.4, at: 'down' },
  { t: 12.75, at: 'her' },
  { t: 39.95, at: 'ahead' },
];
