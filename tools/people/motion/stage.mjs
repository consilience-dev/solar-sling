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
  stride: 0.673,
  /** The first boot (s). */
  boot: 0.16,
};
const D = TUNING.door;

/**
 * `clip` plays from its second `from` at the scene's second `t`. `run` blends the cycles of several recorded runs.
 * `faces` is where he looks (radians) at its start; `travels` is where he goes.
 */
export const SEGMENTS = [
  { t: 0, run: true, travels: 0 },
  { t: 4.72, clip: '143_02', from: 0.02, travels: 0, blend: 0.2 },
  { t: 5.75, clip: '81_10', from: 1.5, faces: 0, blend: 0.35 },
  { t: 7.05, clip: '82_17', from: 5.3, faces: 0, blend: 0.5 },
  { t: 10.7, clip: '81_10', from: 6, faces: 0, blend: 0.8 },
  { t: 15.0, clip: '19_08', from: 0.9, faces: 0, blend: 0.6, back: 9, rate: 0.9 },
  { t: 21.3, clip: '81_10', from: 3.6, faces: 0, blend: 0.8 },
  { t: 29.5, clip: '82_16', from: 2.2, faces: 0, blend: 1 },
  { t: 36.8, clip: '81_10', from: 3, faces: 0, blend: 0.8 },
  { t: 40.2, clip: '143_29', from: 1.5, faces: 0, rate: 1.12, blend: 0.35 },
  { t: 41.3, clip: '104_54', from: 0.8, travels: -Math.PI, blend: 0.3 },
  { t: 42.5, run: true, travels: -Math.PI, blend: 0.2 },
  // The blast behind him: a runner who ducks under something without stopping.
  { t: 43.95, clip: '127_29', from: 0.05, travels: -Math.PI, blend: 0.2 },
  { t: 45.55, run: true, travels: -Math.PI, blend: 0.25 },
];
/** While he is at the door he is held in front of it from, to (s). */
export const HELD = [6.1, 40.1];
/** How far from the door his hips have to stay before and after that (cm), eased in and out over that long (s). */
export const CLEAR = [
  { until: 6.1, by: 14, over: 0.6 },
  { from: 40.15, by: 26, over: 0.35 },
];
export const RUNS = ['09_01', '16_55', '35_17'];

/** The side of a fist on the door (s): which hands. */
export const HITS = [
  ...[7.4, 7.72, 7.98, 8.3].map((t) => ({ t, on: 'r' })),
  ...[9.42, 9.72, 9.98, 10.24].map((t) => ({ t, on: 'lr' })),
  { t: 25.78, on: 'r' },
  { t: 26.55, on: 'r' },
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
/** Where his hands are, his left on +x. `null` leaves the arm to the recording. */
export const HANDS = {
  l: [
    { t: 0, at: null },
    { t: 5.75, at: flat(23, 143) },
    { t: 9.05, at: fist(19, 146) },
    { t: 10.5, at: flat(22, 145) },
    { t: 11.7, at: flat(23, 133), over: 1.2 },
    { t: 13.2, at: flat(21, 142), over: 0.7 },
    { t: 15.0, at: null, over: 0.5 },
    { t: 21.4, at: flat(23, 141), over: 0.6 },
    { t: 30.4, at: flat(20, 151), over: 1.1 },
    { t: 36.9, at: flat(23, 141), over: 0.9 },
    { t: 40.25, at: null, over: 0.35 },
  ],
  r: [
    { t: 0, at: null },
    { t: 5.68, at: flat(-22, 147) },
    { t: 7.05, at: fist(-20, 148) },
    { t: 8.6, at: flat(-23, 146) },
    { t: 9.05, at: fist(-19, 148) },
    { t: 10.5, at: flat(-22, 148) },
    { t: 11.8, at: flat(-23, 134), over: 1.2 },
    { t: 13.1, at: flat(-20, 147), over: 0.7 },
    { t: 15.15, at: null, over: 0.5 },
    { t: 21.6, at: flat(-21, 145), over: 0.6 },
    { t: 25.3, at: fist(-20, 148), over: 0.35 },
    { t: 27.9, at: flat(-18, 149), over: 1 },
    { t: 40.32, at: null, over: 0.35 },
  ],
};

/** On top of the recordings: `bow` rounds his back (radians), `sink` lowers his hips (cm), `upright` takes a bow out,
 * `calm` makes the gestures smaller. */
export const CARRIAGE = [
  { t: 0 },
  { t: 7, bow: 0.05 },
  { t: 11.6, bow: 0.2, sink: 3, over: 1.1 },
  { t: 13.2, bow: 0.04, over: 0.8 },
  { t: 15.2, bow: 0.04, calm: 0.5, over: 0.8 },
  { t: 18.5, bow: 0.14, sink: 4, calm: 0.5, over: 0.2 },
  { t: 19.3, bow: 0.05, calm: 0.5, over: 0.6 },
  { t: 21.4, bow: 0.05, over: 0.6 },
  { t: 25.6, bow: 0.1, over: 0.25 },
  { t: 27.5, bow: 0.06, over: 0.7 },
  { t: 32, bow: 0.2, sink: 2, over: 0.9 },
  { t: 33.8, bow: 0.09, over: 0.8 },
  { t: 36.7, bow: 0.15, sink: 1, over: 0.8 },
  { t: 39.4, bow: 0.04, over: 0.4 },
  { t: 41, over: 0.4 },
  // He flinches from the blast without going all the way down.
  { t: 44.15, upright: 0.3, over: 0.4 },
  { t: 45.5, over: 0.5 },
];
/** What he looks at from `t` on: her window, ahead, or back over his shoulder. */
export const LOOKS = [
  { t: 0, at: 'ahead' },
  { t: 5.3, at: 'her' },
  { t: 8.75, at: 'lock' },
  { t: 9.3, at: 'her' },
  { t: 11.4, at: 'down' },
  { t: 12.75, at: 'her' },
  { t: 40.95, at: 'ahead' },
];
