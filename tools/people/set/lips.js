/**
 * Finds the melted rims of a torn hall, so that a thick lip can grow along them. `rip` in forms.py makes a melted stretch
 * of rim as three strips in a row: the rim itself, across the thickness of the plate, then one strip on either side.
 */
const TUNING = {
  /** Two stretches whose ends are nearer than this are one line (cm), unless it would turn back on itself by this cosine. */
  ...{ joins: 1.2, back: -0.4 },
};

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const size = (a) => Math.sqrt(dot(a, a));
const unit = (a) => a.map((v) => v / (size(a) || 1));

/**
 * The melted rims of `g` as lines: [{ at: [[x, y, z], …], out: [[x, y, z], …], thick, long }]. `at` runs along the middle of
 * the rim, `out` points away from the plate there, `thick` is how thick the rim is and `long` the length of the line (cm).
 * The longest line comes first.
 */
export function lips(g) {
  const at = g.attributes.position.array;
  const facing = g.attributes.facing.array;
  const index = g.index.array;
  const spot = (i) => [at[i * 3], at[i * 3 + 1], at[i * 3 + 2]];
  const looks = (i) => unit([facing[i * 4], facing[i * 4 + 1], facing[i * 4 + 2]]);
  const melted = (i) => facing[i * 4 + 3] < -90;
  /** The strip of two triangles that begins at `i` of the index, if there is a melted one. */
  const strip = (i) => {
    const [a, b, c, a2, c2, d] = index.subarray(i, i + 6);
    if (d === undefined || a !== a2 || c !== c2 || !melted(a) || !melted(d)) return null;
    return { corners: [a, b, c, d].map(spot), look: looks(a) };
  };
  // One face of a stretch: strips in a row that look the same way. `rip` makes long stretches out of several strips.
  const faces = [];
  for (let i = 0; i < index.length; i += 3) {
    const one = strip(i);
    if (!one) continue;
    const last = faces.at(-1);
    if (last?.end === i && dot(last.look, one.look) > 0.9999) last.strips.push(one.corners);
    else faces.push({ look: one.look, strips: [one.corners], start: i });
    i += 3;
    faces.at(-1).end = i + 3;
  }
  const bits = [];
  for (let i = 0; i + 2 < faces.length; i++) {
    const [rim, one, other] = faces.slice(i, i + 3);
    const n = rim.strips.length;
    const inRow = rim.end === one.start && one.end === other.start;
    if (!inRow || one.strips.length !== n || other.strips.length !== n) continue;
    if (dot(one.look, other.look) > -0.9) continue;
    for (const [a, b, c, d] of rim.strips)
      bits.push({ p: [mid(a, d), mid(b, c)], out: rim.look, thick: size(sub(a, d)) });
    i += 2;
  }
  const lines = [];
  for (const { p, out, thick } of bits) {
    // The stretches of one rim come one after the other.
    const last = lines.at(-1);
    const end = last?.at.at(-1);
    if (
      end &&
      size(sub(end, p[0])) < TUNING.joins &&
      dot(unit(sub(end, last.at.at(-2))), unit(sub(p[1], p[0]))) > TUNING.back
    ) {
      last.at.push(p[1]);
      last.out.push(out);
      last.long += size(sub(p[1], p[0]));
    } else lines.push({ at: p, out: [out, out], thick, long: size(sub(p[1], p[0])) });
  }
  return lines.sort((a, b) => b.long - a.long);
}
