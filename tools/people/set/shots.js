/**
 * The cameras of the joined film for every picture that shows him, the hallway or the hall (numbers as in its sequence).
 * Centimetres; the door is at z 47 and he runs towards +z. His side is on the left of the picture, so cameras at the
 * windows stand at x below 0.
 *
 * `long`: seconds in the film. `t`: his own seconds, from and to: whichever part of his acting the picture shows. `clock`:
 * the set's seconds, when they are not his. `keys`: [share of the picture, eye, aim, fov, roll], eased between. `him`:
 * places count from where he is. `eyes`: the aim counts from between his eyes, or where they
 * are in the middle of the picture (`still`). `sunny`: how strongly the sun lights him through his window. `flash`: a light
 * from ahead on him, [share, colour, strength]. `sees`: what he looks at. `acted`: how much of the
 * recorded acting is left in his face. `opens`: how far the camera's eye opens, [share, times], eased between. `alone`: he is
 * not in the picture, and `without` neither. `rests`: from this second of the picture on he nearly stops. `hand`: how far the camera shakes in the hand (cm);
 * `jolt`: after so many seconds the ship is hit and the camera jumps. The rest is as `forced` in play.js.
 */
/** The hall as it is after the hit. Her lamp seems as bright from his side as it does in her own pictures. */
const TORN = { frost: 0.35, battery: 0.6 };
/** How fast his time goes once he rests. */
const SLOW = 0.12;
/** How the camera jumps when the ship is hit: how far (cm) and fast each way, how much the aim goes with it, how it rolls. */
const JOLT = {
  eye: [
    [13, 31],
    [10, 43],
    [6, 27],
  ],
  ...{ aim: 1.5, roll: 0.11, rolls: 22, dies: 0.24, starts: 0.03 },
};
export const SHOTS = {
  // The crowd. `run`: his part of a cast of crew/move, `crowd`: the others of it, both from second 0 at the beginning.
  '1c': {
    ...{
      long: 2.6,
      t: [0.2, 2.8],
      clock: [-20, -17.4],
      near: true,
      state: { calm: 1 },
      eyes: 'still',
      sees: [22, 156, -770],
      acted: 0,
      opens: [[0, 1.7]],
    },
    ...{ run: { name: 'evening', x: -42, z: -900 }, crowd: { name: 'evening', z: -900 } },
    keys: [[0, [-62, 148, -745], [14, -3, 0], 19]],
  },
  // The first shot hits the ship (damage.js). He has left the wall and comes towards the camera; it throws him back at it.
  '10b': {
    ...{
      long: 1,
      t: [0.2, 1.2],
      clock: [-60.12, -59.12],
      near: true,
      state: { calm: 1 },
      acted: 0,
    },
    ...{ jolt: 0.12, opens: [[0, 1.7]] },
    run: {
      name: 'thrown',
      z: -1040,
      slips: { at: 0.14, takes: 0.36, far: -62 },
      slows: { at: 0.52, to: 0.3 },
    },
    crowd: { name: 'thrown', z: -1040 },
    keys: [
      [0, [-4, 112, -650], [-108, 142, -1000], 34],
      [0.2, [-4, 112, -650], [-108, 142, -1000], 34],
      [0.6, [-8, 114, -656], [-146, 138, -960], 34],
      [1, [-8, 114, -656], [-148, 140, -960], 34],
    ],
  },
  '13a': {
    ...{ long: 2.6, t: [0.2, 2.8], clock: [-9, -6.4], without: true, crowd: { name: 'knee' } },
    keys: [[0, [-20, 60, -500], [6, 116, 0], 42]],
  },
  // The camera runs ahead of him and looks back: he is alone against backs, and no face of the crew is in it.
  '13b': {
    ...{ long: 3.4, t: [0.2, 3.6], clock: [-6.4, -3], him: true, even: true },
    ...{ run: { name: 'against', z: -6000 }, crowd: { name: 'against', z: -6000 } },
    keys: [
      [0, [-24, 138, 370], [0, 136, -5992], 30],
      [1, [-14, 147, 235], [0, 138, -4632], 30],
    ],
  },
  '16a': {
    ...{ long: 2.2, t: [0.2, 2.4], clock: [-4, -1.8], him: true, eyes: true, near: true },
    run: { name: 'running', z: -4700 },
    keys: [
      [0, [-70, 157, 190], [-6, -5, 0], 25],
      [1, [-58, 158, 168], [-5, -4, 0], 25],
    ],
  },
  // The whole hall, once, from where 24 shows it cut open: his doorway on the left, hers on the right, the bridge between.
  17: {
    ...{ long: 2.8, t: [5, 5], clock: [-4.4, -1.6], alone: true, open: true },
    state: { glow: 0.45, mist: 0.35 },
    opens: [[0, 0.85]],
    keys: [
      [0, [-980, 250, 1090], [260, 430, 480], 60],
      [0.7, [-980, 250, 1090], [260, 330, 480], 60],
    ],
  },
  // Low behind him, 16 to 6 m from the door, where 23b finds him again; she stands in the far doorway, free on the right.
  18: {
    ...{ long: 2.5, t: [0.2, 2.7], clock: [-1.6, 0.9], him: true, even: true },
    ...{ run: { name: 'last', z: -1600 }, crowd: { name: 'last', z: -1600 } },
    state: { glow: 0.45, waits: true },
    keys: [
      [0, [-115, 100, -450], [36, 160, -1050], 21],
      [1, [-115, 100, -450], [36, 160, 0], 21],
    ],
  },
  '23b': {
    ...{
      long: 1.2,
      t: [2.42, 3.0],
      run: { name: 'running', z: -1000 },
      clock: [1.36, 2.3],
      him: true,
      eyes: true,
      sees: [15, 170, 500],
      near: true,
    },
    flash: [
      [0, '#ffffff', 26],
      [0.22, '#ff8a5c', 13],
      [0.6, '#ff3a1c', 6.5],
      [1, '#ff3a1c', 4.5],
    ],
    keys: [
      [0, [-34, 156, 122], [2, -2, 0], 27, 0],
      [1, [-26, 155, 104], [2, -1, 0], 27, -0.087],
    ],
  },
  24: {
    ...{ long: 2.8, t: [5, 5], clock: [1.9, 4.7], alone: true, open: true },
    state: { melt: true },
    keys: [[0, [-980, 250, 1090], [260, 330, 480], 60]],
  },
  // The wind drags him to the door; it shuts before him and leaves him on his knees.
  26: {
    ...{ long: 3, t: [44.85, 46.45], rests: 1.35, clock: [1.5, 4.5], pose: 50 },
    // The bright hall is gone behind the door, and the eye gets used to the red hallway.
    opens: [
      [0.45, 1],
      [0.75, 1.6],
    ],
    kneels: { z: -62, drag: 210, till: 1.1, sees: [0, 60, 200] },
    keys: [
      [0, [-140, 74, -470], [6, 92, 40], 36],
      [0.45, [-136, 74, -452], [5, 88, 40], 36],
      // Still on its way at the cut, and the whole window stays in the picture.
      [1.15, [-114, 71.7, -350], [-9.2, 72.5, 18], 36],
    ],
  },
  30: {
    ...{ long: 3.5, t: [8, 11.5], alone: true, open: true },
    state: { ...TORN, battery: 0, mirror: 0.6 },
    // Its eye gets used to the dark while it looks up from the sunlit floor.
    opens: [
      [0.05, 1],
      [0.45, 3.4],
      [0.6, 3.4],
      [1, 1.7],
    ],
    keys: [
      [0, [-20, 166, 62], [0, -500, 700], 40],
      [0.5, [-20, 166, 62], [0, 165, 1320], 40],
      [1, [-20, 166, 62], [0, 900, 900], 40],
    ],
  },
  29: {
    ...{ long: 2.5, t: [5.75, 7.7], sunny: 4.2 },
    state: { ...TORN, battery: 0, mirror: 0.45, cold: true },
    keys: [
      [0, [-140, 160, 150], [10, 152, 25], 24],
      [1, [-128, 159, 138], [10, 152, 25], 24],
    ],
  },
  31: {
    ...{
      long: 3.8,
      t: [17.7, 19.8],
      eyes: true,
      near: true,
      state: { ...TORN, battery: 0, prints: 0 },
    },
    keys: [
      [0, [-52, 161, 148], [0, -2, 0], 17],
      [1, [-39, 161, 150], [0, -2, 0], 17],
    ],
  },
  32: {
    ...{ long: 4.8, t: [21.5, 25], state: { ...TORN, battery: 1, mirror: 0.24 } },
    opens: [
      [0.12, 3],
      [0.7, 1.7],
      [0.85, 1],
    ],
    keys: [
      [0, [-30, 165, 75], [0, 158, 1352], 34],
      [0.12, [-30, 165, 75], [0, 158, 1352], 34],
      [1, [-45, 160, 1198], [0, 158, 1352], 15],
    ],
  },
  // Far away all at once: she stands small behind her window. The engine of Mira draws her on top.
  '41b': {
    ...{ long: 3.4, t: [25, 25], alone: true, state: { ...TORN, mirror: 0.24 } },
    keys: [[0, [-45, 160, 1198], [0, 158, 1352], 22]],
  },
  34: {
    ...{ long: 5.2, t: [23.5, 27.5], open: true },
    state: { ...TORN, sun: 0.2, inside: 3.4, battery: 0.8, warm: 1, figure: 34, night: true },
    opens: [
      [0.2, 1],
      [0.85, 1.7],
    ],
    // Out there within 3.3 s, so that there is time to find her; then on slowly, never at rest.
    pace: { drifts: 0.12, from: 0.06, to: 0.62 },
    keys: [
      [0, [-300, 180, 300], [0, 165, 47], 46],
      [1, [-1060, 320, 700], [0, 170, 700], 46],
    ],
  },
  // Places in 49 and 50 are for where fall.js takes him.
  49: {
    ...{ long: 1.8, t: [43.05, 44.85] },
    // The window behind him is a few dots wide: what it mirrors would cost up to 7 ms and nobody sees it.
    state: { mirror: 0 },
    keys: [
      [0, [-55, 96, -3080], [-6, 93, -2300], 9.5],
      [0.5, [-53, 92, -3090], [-6, 91, -2400], 13],
      [1, [-48, 82, -3120], [0, 90, -2750], 28, 0.06],
    ],
  },
  50: {
    ...{ long: 3.8, t: [44.85, 48.65], near: true },
    state: { mirror: 0 },
    opens: [
      [0.1, 1],
      [0.3, 1.7],
    ],
    keys: [
      [0, [-70, 24, -3185], [-12, 36, -3000], 32, 0.16],
      [0.32, [-64, 25, -3142], [-17, 44, -2990], 31, 0.14],
      [0.55, [-62, 28, -3136], [-17, 50, -2990], 30, 0.12],
      [1, [-46, 118, -3160], [-14, 124, -3020], 30, 0.04],
    ],
  },
  '33a': {
    ...{ long: 3.4, t: [21.6, 25], eyes: true, near: true, state: { ...TORN, prints: 0 } },
    keys: [[0, [-28, 161, 125], [0, -1, 0], 18]],
  },
  // Her window stands beside his shoulder, and gets lost behind him as the camera backs away.
  '37b': {
    ...{ long: 5, t: [26, 31] },
    state: { ...TORN, mirror: 0.08, battery: 1.6, cloth: false, cold: true, figure: true },
    keys: [
      [0, [-78, 132, -250], [-6, 146, 20], 36],
      [1, [-64, 84, -900], [0, 138, 20], 36],
    ],
  },
  // Behind his shoulder. His face is on the glass, and her lit window stands beside it.
  39: {
    // Nothing on the glass, neither print nor breath, may lie over his mouth: one reads his words there.
    ...{ long: 2.6, t: [13.2, 15.8], near: true, hand: 1, clean: true, sees: [0, 160, 1352] },
    state: {
      ...TORN,
      mirror: 0.55,
      battery: 1.8,
      cold: true,
      cloth: false,
      figure: true,
    },
    keys: [
      [0, [-51, 164, -34], [-5, 160, 78], 30],
      [1, [-50, 164, -31], [-5, 160, 78], 30],
    ],
  },
  '41c': {
    ...{ long: 2.8, t: [17.2, 20], eyes: 'still', near: true, state: TORN },
    keys: [[0, [-66, 161, 112], [0, -1, 0], 22]],
  },
  '45a': {
    ...{
      long: 1.5,
      t: [39.2, 40.9],
      near: true,
      state: { ...TORN, mirror: 0.22, cold: true, prints: 3, battery: 1.8 },
    },
    keys: [[0, [-95, 158, 5], [8, 151, 45], 32]],
  },
  42: {
    ...{ long: 5, t: [33.2, 38.2], eyes: 'still', near: true, state: { ...TORN, prints: 0 } },
    keys: [[0, [-26, 161, 122], [0, 0, 0], 15.5]],
  },
};
/** The same picture once more, after another one: engine.js lets it go on where the first one stopped. */
SHOTS['1c2'] = { ...SHOTS['1c'], pose: '1c', goesOn: '1c' };

/** His second at share `k` of shot `id`, or after `sec` seconds of it. */
export function secondOf(id, k, sec) {
  return clockOf(SHOTS[id].t, k, sec, SHOTS[id].rests);
}
/** A clock from a to b. With `sec` it goes at its own pace; from `rests` seconds on it nearly stands. */
const clockOf = ([a, b], k, sec, rests) => {
  if (sec === undefined) return a + (b - a) * k;
  if (a === b) return a;
  if (rests === undefined || sec < rests) return a + sec;
  return a + rests + (sec - rests) * SLOW;
};
/** The light of `list` ([share, colour, strength]) at share `k`: [colour, colour, how far between, strength]. */
const along = (list, k) => {
  const i = list.findLastIndex((q) => k >= q[0]);
  const [a, b] = [list[i], list[i + 1] ?? list[i]];
  const s = a === b ? 0 : (k - a[0]) / (b[0] - a[0]);
  return { from: a[1], to: b[1], s, much: a[2] + (b[2] - a[2]) * s };
};
/** The number of `list` ([share, number]) at share `k`. */
const opened = (list, k) => {
  const i = Math.max(
    0,
    list.findLastIndex((q) => k >= q[0]),
  );
  const [a, b] = [list[i], list[i + 1] ?? list[i]];
  return a === b ? a[1] : a[1] + (b[1] - a[1]) * ease(Math.max(0, (k - a[0]) / (b[0] - a[0])));
};
const ease = (x) => x * x * (3 - 2 * x);

/**
 * The camera and the seconds of shot `id` at share `k` of it: { t, forced }. `eyes` is the place between his eyes.
 * With `sec`, the shot has run for that many seconds: the camera's way still fills the whole shot, but he and the set go
 * at their own pace, however long it is.
 */
/** How far the camera is on its way at share `k` of it: a soft start and end, evenly, or its big move first and then a drift. */
function paced({ even, pace }, k) {
  if (even) return k;
  if (!pace) return ease(k);
  const { drifts, from, to } = pace;
  return drifts * k + (1 - drifts) * ease(Math.min(1, Math.max(0, (k - from) / (to - from))));
}

export function shotAt(id, k, { where, eyes, sec }) {
  const s = SHOTS[id];
  const t = secondOf(id, k, sec);
  const i = Math.max(
    0,
    s.keys.findLastIndex((q) => k >= q[0]),
  );
  const [a, b] = [s.keys[i], s.keys[i + 1] ?? s.keys[i]];
  const share = b === a ? 0 : paced(s, (k - a[0]) / (b[0] - a[0]));
  const mix = (n) => a[n].map((v, c) => v + (b[n][c] - v) * share);
  const [eye, aim] = [mix(1), mix(2)];
  if (s.him) eye[2] += where(t)[2];
  if (s.eyes)
    aim.forEach((v, c) => {
      aim[c] = v + eyes[c];
    });
  const { near = false, open = false, state, clean, sunny, alone, without, kneels } = s;
  const crowd = s.crowd && { ...s.crowd, at: s.t[0] };
  // Held by hand: never quite still, and never a jolt.
  if (s.hand)
    aim.forEach((v, c) => {
      aim[c] = v + s.hand * (Math.sin(t * 5.1 + c * 2) * 0.5 + Math.sin(t * 8.7 + c * 4.1) * 0.25);
    });
  let tilt = 0;
  if (s.jolt !== undefined) {
    const q = (sec ?? k * s.long) - s.jolt;
    const hit = q > 0 ? Math.exp(-q / JOLT.dies) * Math.min(1, q / JOLT.starts) : 0;
    JOLT.eye.forEach(([far, fast], c) => {
      eye[c] += far * hit * Math.sin(q * fast + c);
      aim[c] -= far * JOLT.aim * hit * Math.sin(q * fast * 0.8 + c * 2);
    });
    tilt = JOLT.roll * hit * Math.cos(q * JOLT.rolls);
  }
  const flash = s.flash && along(s.flash, k);
  return {
    t,
    forced: {
      ...{ eye, aim, near, open, state, clean, flash, sunny, alone, without, kneels, crowd },
      ...{ pose: s.pose ?? id, share: k },
      ...{
        fov: a[3] + (b[3] - a[3]) * share,
        roll: (a[4] ?? 0) + ((b[4] ?? 0) - (a[4] ?? 0)) * share + tilt,
      },
      ...(s.opens ? { exposure: opened(s.opens, k) } : {}),
      ...(s.clock ? { clock: clockOf(s.clock, k, sec) } : {}),
    },
  };
}
