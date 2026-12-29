/**
 * The runner, older. Human Lab's people have no age, so time is added here: lines that stay when the face rests (its own
 * wrinkle map, never quite off), a sculpted face (bags, folds, hollows, a heavier brow), tired eyes, stubble and grey.
 */
/** `swept` is drawn by haircut.js. */
/**
 * How tall he stands, for Human Lab (cm). PG wants 5'10", which is 177.8 from his bare sole to the crown of his skull, and
 * Human Lab's own number comes out 0.2 lower than that.
 */
const TALL = 177.6;
const HAIR = { color: '#2b1d15', style: 'swept' };
const EYES = { color: '#38220f', inner: '#4a2c14' };

/** `build` is in standard deviations of real people. `age` is lines, sculpting, and dark round the eyes, 0 to 1. */
export const MEN = [
  {
    id: 'thirties',
    name: 'Early thirties',
    note: 'Light brown skin, black hair, a day of beard',
    build: {
      faceWidth: -0.3,
      jawWidth: 0.5,
      faceLength: 0.2,
      chinOut: 0.9,
      browRidge: 0.7,
      browHeight: -0.35,
      eyeHeight: 0.4,
      eyeWidth: 0.7,
      noseLength: 0.2,
      noseWidth: -0.2,
      noseBridge: 0.6,
    },
    age: {
      lines: [0.05, 0.1, 0.1, 0.1],
      sculpt: 0.3,
      dark: 0.55,
      bags: 1,
      ears: 1,
      full: 0.6,
      mouth: 1,
    },
    asym: 1.4,
    surface: { colour: 1 },
    brows: { dense: 0.8, thick: 1.1 },
    recipe: {
      skin: { tone: 4.6, oil: 1, relief: 1.1, sun: 0.3, redness: 0.9, lips: 0.3, freckles: 0.1 },
      hair: { ...HAIR, color: '#0e0a08', brows: 1.3 },
      eyes: { color: '#3a2010', inner: '#54300f', pupil: 0.33, ring: 0.7, red: 0.2 },
    },
  },
  {
    id: 'worn',
    name: 'Late thirties',
    note: 'Lean, tired, heavy stubble',
    build: {
      jawWidth: 0.7,
      faceWidth: 0,
      browRidge: 0.9,
      browHeight: -0.9,
      eyeHeight: -0.2,
      lipFullness: -0.7,
      noseLength: 0.5,
    },
    age: { lines: [0.4, 0.5, 0.5, 0.55], sculpt: 0.75, dark: 0.9 },
    surface: { colour: 1, stubble: 1.2 },
    recipe: {
      skin: { tone: 1.75, stubble: 1.25, relief: 2.1, sun: 0.7, redness: 1.1, lips: 0.3 },
      hair: { ...HAIR, grey: 0.03, brows: 1.35 },
      eyes: { ...EYES, red: 0.5 },
    },
  },
  {
    id: 'rugged',
    name: 'Mid forties',
    note: 'Broad jaw, heavy brow, lined',
    build: {
      jawWidth: 1.7,
      faceWidth: 0.7,
      chinWidth: 1.1,
      browRidge: 1.5,
      browHeight: -0.9,
      eyeHeight: -0.3,
      lipFullness: -1,
      noseLength: 0.7,
      noseWidth: 0.6,
      noseBridge: 0.5,
    },
    age: { lines: [0.7, 0.8, 0.8, 0.85], sculpt: 1.1, dark: 1 },
    surface: { colour: 1, stubble: 1.2 },
    recipe: {
      skin: { tone: 1.9, stubble: 1.6, relief: 2.6, sun: 1, redness: 1.2, lips: 0.22 },
      hair: { ...HAIR, grey: 0.1, brows: 1.6 },
      eyes: { ...EYES, red: 0.55 },
    },
  },
  {
    id: 'veteran',
    name: 'Early fifties',
    note: 'Greying hair, deep lines',
    build: {
      jawWidth: 1,
      faceWidth: -0.3,
      faceLength: 0.6,
      browRidge: 1.4,
      browHeight: -0.9,
      eyeHeight: -0.5,
      lipFullness: -1.4,
      noseLength: 1.1,
      noseWidth: 0.5,
    },
    age: { lines: [1, 1, 1.05, 1.1], sculpt: 1.4, dark: 1.15 },
    surface: { colour: 1, stubble: 1.2 },
    recipe: {
      skin: {
        tone: 1.7,
        stubble: 1.4,
        relief: 3,
        sun: 1,
        redness: 1.25,
        lips: 0.15,
        freckles: 0.7,
      },
      hair: { ...HAIR, grey: 0.42, brows: 1.4 },
      eyes: { ...EYES, red: 0.6 },
    },
  },
  {
    id: 'young',
    name: 'The first one',
    note: 'As he was',
    build: {},
    age: { lines: [0, 0, 0, 0], sculpt: 0, dark: 0 },
    surface: { colour: 0.25, stubble: 0.3 },
    recipe: { skin: { tone: 1.7 }, hair: { color: '#1c1614', style: 'curly' }, eyes: EYES },
  },
];

const bump = (x, y, sx, sy) => Math.exp(-((x / sx) ** 2) - (y / sy) ** 2);
/** Distance to a line of points, and which side of it, + is outwards. */
function toLine(x, y, line) {
  let best = [99, 0, 0];
  for (let i = 0; i < line.length - 1; i++) {
    const [[ax, ay], [bx, by]] = [line[i], line[i + 1]];
    const [ux, uy] = [bx - ax, by - ay];
    const t = Math.min(1, Math.max(0, ((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy)));
    const [dx, dy] = [x - ax - ux * t, y - ay - uy * t];
    const d = Math.hypot(dx, dy);
    if (d < best[0]) best = [d, Math.sign(dx * -uy + dy * ux) || 1, (i + t) / (line.length - 1)];
  }
  return best;
}
const FOLD = [
  [1.75, 158.5],
  [2.6, 157],
  [3.15, 155.3],
  [3.4, 153.6],
];
const TROUGH = [
  [1.5, 161.1],
  [2.4, 160.2],
  [3.4, 159.75],
  [4.5, 160],
];
const BAG = [
  [1.6, 161.35],
  [2.2, 160.75],
  [3.1, 160.45],
  [4, 160.7],
  [4.7, 161.3],
];
const MOUTH = [
  [2.75, 154.2],
  [3, 152.4],
];
const ends = (t) => Math.sin(Math.PI * Math.min(1, Math.max(0, t * 0.9 + 0.06))) ** 0.5;

/** How far time moves the skin at a point of the resting face, outwards (cm), and down. */
function time(x, y, z) {
  if (z < 0) return [0, 0];
  let [out, down] = [0, 0];
  const [f, fs, ft] = toLine(x, y, FOLD);
  out += ends(ft) * (-0.13 * bump(f, 0, 0.2, 1) + (fs > 0 ? 0.16 * bump(f - 0.6, 0, 0.55, 1) : 0));
  const [e, es, et] = toLine(x, y, TROUGH);
  out += ends(et) * (-0.1 * bump(e, 0, 0.22, 1) + (es > 0 ? 0.12 * bump(e - 0.45, 0, 0.32, 1) : 0));
  const [m, , mt] = toLine(x, y, MOUTH);
  out -= ends(mt) * 0.08 * bump(m, 0, 0.18, 1);
  out += 0.22 * bump(x - 4.7, y - 151.6, 1.1, 1.1); // jowl
  out -= 0.32 * bump(x - 5.3, y - 156, 1.2, 1.9); // cheek
  out -= 0.22 * bump(x - 6.4, y - 167.5, 1, 1.8); // temple
  out += 0.13 * bump(x - 3, y - 165.2, 2.4, 0.7); // brow
  out += 0.05 * bump(x - 4.3, y - 164.1, 1.1, 0.4); // the lid's hood
  down += 0.07 * bump(x - 4.2, y - 164.8, 1.8, 0.9);
  down += 0.14 * bump(x - 4, y - 153.5, 1.8, 2);
  return [out, down];
}

/** What makes his left (x > 0) and right side differ, besides Human Lab's own `asym`: sideways and up (cm). */
const uneven = (x, y) => {
  const at = (cx, cy, sx, sy) => bump(x - cx, y - cy, sx, sy);
  return [
    0.09 * at(0, 160.8, 1.3, 1.6) - 0.05 * at(0, 151.5, 3, 1.5),
    0.05 * at(4, 164.9, 2, 0.9) -
      0.05 * at(-3.6, 164.7, 2, 0.8) +
      0.07 * at(2.4, 155.2, 1, 0.8) -
      0.05 * at(1.8, 158, 0.6, 0.6),
  ];
};

/** Bags, that grow with `bags`: a soft pouch under each lid and the groove below it, outwards (cm). */
function bagAt(x, y, z) {
  if (z < 4) return 0;
  const [d, side, t] = toLine(x, y, BAG);
  const pouch = side > 0 ? 0.2 * bump(d - 0.5, 0, 0.36, 1) : 0;
  return ends(t) * (pouch - 0.13 * bump(d, 0, 0.2, 1));
}

/** Softness under the chin, that grows with `full`: how far out at a point of the resting face (cm). */
const underChin = (x, y, z) =>
  0.55 * bump(x, y - 149.2, 3.4, 1.5) * Math.min(1, Math.max(0, z / 4));

/**
 * Makes a person able to age. Call it once, before the first picture. Returns set(age). `mouth` is how the scanned man's lips
 * differ from the average ones (cm for each point): how much of it a man has is `mouth` in his `age`.
 */
export function aging(human, { THREE, T }, mouth) {
  const { head } = human;
  const { pos, re } = head.d;
  const n = head.n;
  // The normals of the resting head.
  head.cur.set(pos);
  head.normals();
  const move = new Float32Array(n * 3);
  const bags = new Float32Array(n * 3);
  const odd = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const k = i * 3;
    const [out, down] = time(Math.abs(pos[k]), pos[k + 1], pos[k + 2]);
    // The lids' edges stay on the eyes.
    const free = Math.min(1, Math.max(0, (re[i] - 5) / 22));
    for (let c = 0; c < 3; c++) move[k + c] = head.nrm[k + c] * out * free;
    const bag = bagAt(Math.abs(pos[k]), pos[k + 1], pos[k + 2]) * (pos[k] < 0 ? 1.12 : 0.9);
    for (let c = 0; c < 3; c++) bags[k + c] = head.nrm[k + c] * bag * free;
    move[k + 1] -= down * free;
    if (pos[k + 2] > 3) {
      const [side, up] = uneven(pos[k], pos[k + 1]);
      odd[k] = side * free;
      odd[k + 1] = up * free;
    }
  }
  const chin = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const k = i * 3;
    const out = underChin(Math.abs(pos[k]), pos[k + 1], pos[k + 2]);
    for (let c = 0; c < 3; c++) chin[k + c] = head.nrm[k + c] * out;
  }
  const dark = T.uniform(0);
  const m = human.headPart.mesh.material;
  const p = T.attribute('rp', 'vec3').toVarying();
  const own = m.colorNode;
  m.colorNode = T.Fn(() => {
    const c = own.toVar();
    const x = T.abs(p.x);
    const spot = (cx, cy, sx, sy) =>
      T.exp(x.sub(cx).div(sx).pow(2).add(p.y.sub(cy).div(sy).pow(2)).negate());
    const front = T.smoothstep(4, 8, p.z);
    const eye = spot(2.6, 160.7, 1.5, 0.75)
      .add(spot(1.55, 162, 0.5, 0.9).mul(0.8))
      .add(spot(3.4, 163.9, 1.6, 0.5).mul(0.5))
      .min(1)
      .mul(front)
      .mul(dark);
    c.assign(T.vec4(c.rgb.mul(T.mix(T.vec3(1), T.vec3(0.66, 0.52, 0.45), eye.mul(0.75))), 1));
    return c;
  })();
  m.needsUpdate = true;
  const lines = [0, 0, 0, 0];
  const w = human.u.wrinkle.value;
  w.set = (...v) =>
    THREE.Vector4.prototype.set.apply(
      w,
      v.map((q, i) => Math.max(q, 0) * 0.75 + lines[i]),
    );
  // Ears a little further forward than Human Lab's, and higher. The skin round them follows.
  const ears = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const k = i * 3;
    const [x, y, z] = [Math.abs(pos[k]) - 8, pos[k + 1] - 160.3, pos[k + 2] - 1.8];
    const w = Math.exp(-((x / 3) ** 2) - (y / 5) ** 2 - (z / 4.2) ** 2);
    ears[k + 2] = 0.65 * w;
    ears[k + 1] = 0.25 * w;
  }
  return (age) => {
    age.lines.forEach((v, i) => {
      lines[i] = v;
    });
    dark.value = age.dark;
    const lips = mouth ? (age.mouth ?? 0.5) : 0;
    head.extra = move.map(
      (q, i) =>
        (lips && mouth[i] * lips) +
        q * age.sculpt +
        ears[i] * (age.ears ?? 0) +
        chin[i] * (age.full ?? 0) +
        odd[i] +
        bags[i] * (age.bags ?? 0),
    );
  };
}

/** His recipe, with the bones of his face set. */
export function recipeOf(man, lab, base) {
  const M = lab.measures;
  let coef = { ...base.coef };
  for (const [k, sd] of Object.entries(man.build))
    coef = M.set(k, M.get(k, coef) + sd * M.sd(k), coef);
  return { ...base, ...man.recipe, asym: man.asym ?? 1, scale: { height: TALL }, coef };
}
