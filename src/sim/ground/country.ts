import { smoothstep } from '@/core/dmath';
import { newSlope, noise, type Slope } from './noise';

/**
 * Land that water has worked on: rolling country between the wide lands and the smallest hills, and valleys that rivers
 * have cut into all of it. A valley knows how far away its river is, so its floor is level, its walls are steep, and the
 * river itself is in the picture from orbit down to its banks.
 */
export interface CountrySpec {
  /** Height of the hills as a share of their width. */
  hills: number;
  /** Half the width of a main river, m. */
  river: number;
  /** How deep the main valleys lie below the lands round them, m. */
  deep: number;
}

const TUNING = {
  /** Bends that keep the hills from being round blobs: their width, m, and how far they push, m. */
  bend: { wide: 58_000, by: 15_000 },
  hills: {
    ...{ from: 33_000, to: 900, step: 0.49, fade: 0.68 },
    /** Whole regions are flat and others are hilly. */
    regions: 240_000,
    least: 0.22,
  },
  /** Between these heights over the land round them hills turn to mountains, m, how high those are by their width, and
   * the widest, m. */
  alps: {
    from: [300, 1700] as [number, number],
    high: 0.2,
    fade: 0.72,
    widest: 20_000,
    crest: 0.07,
  },
  seen: [2, 4] as const,
  /** Width of the net of each kind of valley, m, its floor beside the river, its river, and how its walls rise. */
  valleys: [
    { net: 170_000, floor: 1300, river: 1, wall: 0.03, bowl: 75_000 },
    { net: 47_000, floor: 420, river: 0.3, wall: 0.06, bowl: 24_000 },
    { net: 14_500, floor: 90, river: 0.07, wall: 0.13, bowl: 8000 },
  ] as const,
  /** Bends of a river: width and reach, m. */
  turns: [
    [7400, 1500],
    [2300, 420],
    [800, 90],
  ] as const,
  /** A side valley climbs by this away from its main valley, m to the m, up to so many m. */
  climb: [0.028, 900] as const,
  /** A plain rises by this away from its river, m to the m. */
  plain: 0.012,
  /** Rounding between a wall and the land above it, m. */
  round: 90,
  /** The flattest place of the net counts as this steep, or lakes without end would lie there. */
  flat: 0.55,
  /** A river too narrow for the points is drawn as wide as this share of the room between them, up to so many m. */
  shown: [0.55, 900] as const,
  /** So much of the ranges is still in the floor of a valley between them. */
  kept: 0.22,
};

/** What the country leaves for the smaller shapes that come after it. */
export interface Carved {
  h: number;
  /** 0 on the floor of a valley, where nothing small may stand up, to 1 away from it. */
  free: number;
  /** How far inside the river's banks the place lies, m, or less than 0. */
  wet: number;
  /** Nothing that comes later cuts deeper than this, m. */
  least: number;
}

const [bit, bend, fork] = [newSlope(), newSlope(), newSlope()];
export const carved: Carved = { h: 0, free: 1, wet: -1e9, least: -1e9 };

/** Adds hills to a height `h` whose slope is `s`, and cuts the valleys. `low` is the wide lie of the land alone. */
export function workLand(
  spec: Readonly<CountrySpec>,
  px: number,
  py: number,
  pz: number,
  h: number,
  low: number,
  s: Slope,
  seed: number,
  cell: number,
  /** The level of the sea, m. */
  shore: number,
): Carved {
  const { hills, seen, valleys, turns, climb, round, flat, shown, kept } = TUNING;
  const b = TUNING.bend;
  noise(px / b.wide, py / b.wide, pz / b.wide, seed + 7201, bend);
  noise(py / b.wide, pz / b.wide, px / b.wide, seed + 7202, fork);
  const [qx, qy, qz] = [px + b.by * bend.h, py + b.by * fork.h, pz + b.by * (bend.h - fork.h)];

  noise(px / hills.regions, py / hills.regions, pz / hills.regions, seed + 7211, bit);
  const region = hills.least + (1 - hills.least) * smoothstep(-0.25, 0.35, bit.h);
  // High up the hills are mountains, with ridges for tops.
  const alps = smoothstep(...TUNING.alps.from, h - low);
  let tall = spec.hills * region * (1 - alps);
  let sharp = TUNING.alps.high * alps;
  let i = 0;
  for (
    let w = hills.from;
    w > hills.to;
    w *= hills.step, tall *= hills.fade, sharp *= TUNING.alps.fade, i++
  ) {
    const share = smoothstep(seen[0], seen[1], w / cell);
    if (share <= 0) break;
    noise(qx / w, qy / w, qz / w, seed + 7220 + i, bit);
    // Round below and drawn up to crests above, as slopes are that creep toward their streams.
    const up = 0.5 + 0.5 * bit.h;
    const k = tall * share * 2;
    h += k * w * (up * up - 0.3);
    let lean = k * up;
    if (sharp > 0 && w < TUNING.alps.widest) {
      // Round at the very crest. Gullies follow the slope, and where it turned round at once they would tear a wall.
      const { crest } = TUNING.alps;
      const off = Math.sqrt(bit.h * bit.h + crest * crest);
      const side = bit.h / off;
      const ridge = Math.max(0, 1 - 1.9 * (off - crest));
      const much = sharp * share;
      h += much * w * (ridge * ridge - 0.45);
      lean -= much * 3.8 * side * ridge;
    }
    s.x += lean * bit.x;
    s.y += lean * bit.y;
    s.z += lean * bit.z;
  }

  let free = 1;
  let wet = -1e9;
  let least = 1e9;
  // Rivers run down to the sea and never under it, however deep they cut.
  const over = low + kept * (h - low) * smoothstep(0, 2500, h - low) - shore;
  let floor = shore + (over > 0 ? Math.max(over - spec.deep, 0.3 * over) : over);
  for (let v = 0; v < valleys.length; v++) {
    const { net, floor: wide, river, wall, bowl } = valleys[v]!;
    const share = smoothstep(seen[0], seen[1], net / cell);
    if (share <= 0) break;
    noise(qx / net, qy / net, qz / net, seed + 7301 + v, bit);
    const steep = Math.sqrt(bit.x * bit.x + bit.y * bit.y + bit.z * bit.z);
    let off = (bit.h * net) / Math.max(flat, steep);
    const near = Math.abs(off) < 6 * wide + 4000;
    const [gx, gy, gz] = [bit.x / (steep + 1e-9), bit.y / (steep + 1e-9), bit.z / (steep + 1e-9)];
    if (near)
      for (let t = 0; t < turns.length; t++) {
        const [w, by] = turns[t]!;
        const seenTurn = smoothstep(seen[0], seen[1], w / cell);
        if (seenTurn <= 0) break;
        noise(px / w, py / w, pz / w, seed + 7320 + t, fork);
        off += fork.h * by * seenTurn * [1, 0.5, 0.2][v]!;
      }
    const side = off < 0 ? -1 : 1;
    const away = side * off;
    const out = Math.max(0, away - wide);
    least = Math.min(least, floor + out * TUNING.plain);
    const top = floor + out * wall + (out * out) / bowl;
    // The lower of the two, with a round edge between them.
    const d = h - top;
    if (d > -round) {
      const cut = share * (d > round ? d : ((d + round) * (d + round)) / (4 * round));
      const part = share * smoothstep(-round, round, d);
      h -= cut;
      const rise = side * (out > 0 ? wall + (2 * out) / bowl : 0) * part;
      s.x += -s.x * part + gx * rise;
      s.y += -s.y * part + gy * rise;
      s.z += -s.z * part + gz * rise;
    }
    free = Math.min(free, 1 - share * (1 - smoothstep(0, 2.2 * wide, out)));
    const drawn = Math.min(
      shown[1],
      Math.max(spec.river * river, cell * shown[0] * (v === 0 ? 1 : 0.5)),
    );
    // Side streams are not seen from orbit.
    if (cell < 3500 / (1 + 4 * v)) wet = Math.max(wet, drawn - away);
    // Side valleys come down to the main one, and are level with it where they meet.
    floor += Math.min(climb[1], climb[0] * out);
  }
  // No land lies lower than the rivers that drain it: hollows between them are filled to a plain.
  const lack = least - h;
  if (lack > -round && least < 1e8) {
    const filled = lack > round ? lack : ((lack + round) * (lack + round)) / (4 * round);
    const kept = 1 - smoothstep(-round, round, lack);
    h += filled;
    s.x *= kept;
    s.y *= kept;
    s.z *= kept;
  }
  carved.h = h;
  carved.free = free;
  carved.wet = wet;
  carved.least = least < 1e8 ? least - round : -1e9;
  return carved;
}
