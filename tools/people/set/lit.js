/**
 * The light on him comes only from things that are there: the lamps and red tubes of his hallway, the open door, the
 * window once it is shut, the bright doorway at the far end and whatever burns. This works out what they give him at his
 * place, so that nothing has to light him that nobody could see.
 */
const TUNING = {
  /** The door (cm), the length of a bay, and after how many bays the hallway repeats: as in shapes.py. */
  ...{ door: 47, bay: 240, period: 3 },
  /** So many bays on either side of him count. */
  reach: 9,
  /** His face stands this high (cm). */
  face: 158,
  /** How bright each lamp is for one unit of its colour in look.js, and its size (cm2). */
  lamp: { y: 392, bright: 5, size: 8400 },
  /** The tubes run up both walls: the middle of one half, and its size. */
  tube: { x: 215, y: 290, bright: 5, size: 800 },
  beacon: { y: 380, bright: 9, size: 260 },
  /** The doorway while the door is open, the window once it is shut, and the two displays beside it. */
  way: { y: 150, size: 57000 },
  pane: { y: 155, size: 20200 },
  sign: { x: 236, y: 151, size: 3100 },
  /** What burns lights like look.js: this much over the square of how far it is, never nearer than `least` (cm2). */
  burst: { size: 40000, least: 9000 },
  /** One unit of this light, as strong as his lamps count it: walls and floor throw it back several times. */
  gain: 2.9,
  /** How much of what comes from everywhere at once his surroundings give. */
  around: 1,
  /** Never darker than this: walls that are lit at all throw a little back. */
  least: 0.22,
  /** Which tubes burn, glow or are out: up to this share, and how strongly. */
  ribs: [
    [0.3, 1.35],
    [0.55, 0.32],
    [1, 0.03],
  ],
  /**
   * A lamp on the camera's side of him lights what we see of him, one behind him his edges: this far (as the cosine of
   * the angle on the floor) it goes over from one to the other.
   */
  side: 0.3,
  /** The lamps themselves are far brighter than what the walls throw back: this much more comes straight from them. */
  straight: 1.5,
  /** At his door the light comes together as one from above, as the close pictures there were set up; so far from it (cm) no more. */
  ownDoor: [250, 900],
  /** What a lamp that is out still gives. */
  out: 0.07,
  /** Numbers for `chance`: for the lamps and for the tubes. */
  chance: { lamp: [0.055, 0.4, 0.51], tube: [0.179, 0.421, 0.755] },
  /** The bay whose lamp flickers after the hall was cut open. */
  broken: -2,
  /**
   * After the first hit the lamps go out one bay after another, from bay `from` on, `each` seconds apart. `falls`: from
   * when to when in its own seconds a bay is dark, and how much of its light is gone.
   */
  dark: {
    ...{ from: -12, each: 0.036 },
    falls: [
      [0, 0.24, 0.97],
      [0.3, 0.38, 0.8],
      [0.47, 0.5, 0.45],
    ],
  },
};
export const { chance: CHANCE, ribs: RIBS, dark: DARK, broken: BROKEN } = TUNING;

/** What is left of the lamps of bay `k`, `hit` seconds after the first hit: 0 to 1. look.js has the same formula. */
export function dark(k, hit) {
  const s = hit - Math.max(0, k - DARK.from) * DARK.each;
  return DARK.falls.reduce((on, [from, to, much]) => on - (s >= from && s <= to ? much : 0), 1);
}

/** A number from 0 to 1 for bay `k`, always the same. look.js has the same formula: it is exact on every graphics chip. */
export function chance(k, [a, b, c]) {
  const x = k * k * a - k * b + c;
  return x - Math.floor(x);
}
const colour = () => [0, 0, 0];

/**
 * `at`: where he stands [x, y, z]. `u`: the lights of look.js, each { r, g, b }, with `dead`, `calm`, `hit`, `flicker`, `burstAt`
 * and `exitAt`. `eye`: where the camera stands. Returns { front, back, around }: the first two are { way, colour } (towards
 * the light). `front` is every white lamp on the camera's side of him, each from where it hangs, so it slides over him
 * while he passes below. `back` is those behind him and all that is red. `around` is what comes from all sides.
 */
export function lit([x, y, z], u, eye) {
  const sums = { white: [colour(), colour()], red: [colour(), colour()] };
  const split = { front: [colour(), colour()], back: [colour(), colour()] };
  const me = [x, y + TUNING.face, z];
  const ahead = Math.hypot(eye.x - x, eye.z - z) || 1;
  const view = [(eye.x - x) / ahead, 0, (eye.z - z) / ahead];
  /** A flat lamp of `size` at `from`, as bright as `c` times `k`. */
  const add = (kind, from, c, k, size, straight = 1) => {
    const to = from.map((v, i) => v - me[i]);
    const far = Math.hypot(...to) || 1;
    const much = (k * Math.PI * size) / (size + Math.PI * far * far);
    const [all, way] = sums[kind];
    const rgb = [c.r * much, c.g * much, c.b * much];
    const sum = rgb[0] + rgb[1] + rgb[2];
    for (let i = 0; i < 3; i++) {
      all[i] += rgb[i];
      way[i] += (to[i] / far) * sum;
    }
    const facing = (to[0] * view[0] + to[2] * view[2]) / far / TUNING.side;
    const s = Math.min(1, Math.max(0, facing * 0.5 + 0.5));
    const front = kind === 'red' ? 0 : s * s * (3 - 2 * s);
    for (const [name, part] of [
      ['front', front],
      ['back', 1 - front],
    ]) {
      const [bright, where] = split[name];
      for (let i = 0; i < 3; i++) {
        bright[i] += rgb[i] * part * straight;
        where[i] += (to[i] / far) * sum * part * straight;
      }
    }
  };
  const { door, bay, period, lamp, tube, beacon, way, pane, sign, burst } = TUNING;
  const here = Math.floor((z - door) / bay);
  const red = 1 - u.calm;
  for (let k = here - TUNING.reach; k <= Math.min(0, here + TUNING.reach); k++) {
    const lives =
      (chance(k, CHANCE.lamp) >= u.dead ? 1 : TUNING.out) *
      dark(k, u.hit ?? -9) *
      (k === BROKEN ? (u.flicker ?? 1) : 1);
    const rib = RIBS.find(([to]) => chance(k, CHANCE.tube) < to)[1] * red + u.calm;
    const line = door + k * bay;
    for (const side of [-1, 1])
      add('red', [side * tube.x, tube.y, line], u.strip, tube.bright * rib * lives, tube.size);
    if (k === 0) continue;
    // The bay with a turning lamp has no white ones.
    const turning = k < -1 && (-2 - k) % period === 1;
    const from = [0, turning ? beacon.y : lamp.y, line + bay / 2];
    if (turning) add('red', from, u.beacon, beacon.bright * lives, beacon.size);
    else add('white', from, u.lamp, lamp.bright * lives, lamp.size, TUNING.straight);
  }
  add('white', [0, way.y, door], u.open, 1, way.size);
  add('white', [0, pane.y, door], u.glass, 1, pane.size);
  for (const side of [-1, 1]) add('red', [side * sign.x, sign.y, door], u.sign, red, sign.size);
  add('white', [0, way.y, door + u.exitAt], u.exit, 1, way.size);
  const at = u.burstAt;
  const near = (at.x - me[0]) ** 2 + (at.y - me[1]) ** 2 + (at.z - me[2]) ** 2;
  // Undoes the sum in `add`, because look.js has its own for what burns.
  const flare = burst.size / (near + burst.least);
  add('white', [at.x, at.y, at.z], u.burst, (flare * (1 + Math.PI * near)) / Math.PI, 1);

  const around = colour();
  const pick = ([all, to]) => {
    const total = all[0] + all[1] + all[2];
    const length = Math.hypot(...to);
    const share = total > 0 ? length / total : 0;
    return {
      way: length > 0 ? to.map((v) => v / length) : [0, 1, 0],
      colour: all.map((v) => v * share * TUNING.gain),
    };
  };
  for (const [all, to] of Object.values(sums)) {
    const total = all[0] + all[1] + all[2];
    const share = total > 0 ? Math.hypot(...to) / total : 0;
    for (let i = 0; i < 3; i++) around[i] += all[i] * (1 - share) * TUNING.around;
  }
  const [begin, end] = TUNING.ownDoor;
  const free = Math.min(1, Math.max(0, (Math.abs(z - door) - begin) / (end - begin)));
  const mix = (a, b) => ({
    way: a.way.map((v, i) => v + (b.way[i] - v) * free),
    colour: a.colour.map((v, i) => v + (b.colour[i] - v) * free),
  });
  const [front, back] = [
    mix(pick(sums.white), pick(split.front)),
    mix(pick(sums.red), pick(split.back)),
  ];
  return { front, back, around: around.map((v) => v * TUNING.gain + TUNING.least) };
}

/** The power fails: from which z (cm) on, and how fast the dark runs to the door (cm/s). */
export const FAILS = { at: -1900, fast: 3300 };
/** Up to which z (cm) the lamps have gone out at second `t`, when the power fails at second `from`: bay by bay to the door. */
export const blackout = (t, from) => (t > from ? FAILS.at + FAILS.fast * (t - from) : -1e6);
