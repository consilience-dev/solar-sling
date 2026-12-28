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
  /** What a lamp that is out still gives. */
  out: 0.07,
  /** Numbers for `chance`: for the lamps and for the tubes. */
  chance: { lamp: [0.055, 0.4, 0.51], tube: [0.179, 0.421, 0.755] },
};
export const { chance: CHANCE, ribs: RIBS } = TUNING;

/** A number from 0 to 1 for bay `k`, always the same. look.js has the same formula: it is exact on every graphics chip. */
export function chance(k, [a, b, c]) {
  const x = k * k * a - k * b + c;
  return x - Math.floor(x);
}
const colour = () => [0, 0, 0];

/**
 * `at`: where he stands [x, y, z]. `u`: the lights of look.js, each { r, g, b }, with `dead`, `calm`, `burstAt` and
 * `exitAt`. Returns { white, red, around }: the first two are { way, colour } (towards
 * the light), and `around` is what comes from all sides.
 */
export function lit([x, y, z], u) {
  const sums = { white: [colour(), colour()], red: [colour(), colour()] };
  const me = [x, y + TUNING.face, z];
  /** A flat lamp of `size` at `from`, as bright as `c` times `k`. */
  const add = (kind, from, c, k, size) => {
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
  };
  const { door, bay, period, lamp, tube, beacon, way, pane, sign, burst } = TUNING;
  const here = Math.floor((z - door) / bay);
  const red = 1 - u.calm;
  for (let k = here - TUNING.reach; k <= Math.min(0, here + TUNING.reach); k++) {
    const lives = chance(k, CHANCE.lamp) >= u.dead ? 1 : TUNING.out;
    const rib = RIBS.find(([to]) => chance(k, CHANCE.tube) < to)[1] * red + u.calm;
    const line = door + k * bay;
    for (const side of [-1, 1])
      add('red', [side * tube.x, tube.y, line], u.strip, tube.bright * rib * lives, tube.size);
    if (k === 0) continue;
    // The bay with a turning lamp has no white ones.
    const turning = k < -1 && (-2 - k) % period === 1;
    const from = [0, turning ? beacon.y : lamp.y, line + bay / 2];
    if (turning) add('red', from, u.beacon, beacon.bright * lives, beacon.size);
    else add('white', from, u.lamp, lamp.bright * lives, lamp.size);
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
    for (let i = 0; i < 3; i++) around[i] += all[i] * (1 - share) * TUNING.around;
    return {
      way: length > 0 ? to.map((v) => v / length) : [0, 1, 0],
      colour: all.map((v) => v * share * TUNING.gain),
    };
  };
  const [white, warm] = [pick(sums.white), pick(sums.red)];
  return { white, red: warm, around: around.map((v) => v * TUNING.gain + TUNING.least) };
}
