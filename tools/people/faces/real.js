/**
 * Skin and lips from photographs of a real man. A scanned head was fitted to this one once (each point of his head knows
 * its place in the scan's pictures), so its pores, beard shadow, soft lips and uneven colour are drawn on him as they were
 * photographed. Only the shade of brown is made here. The pictures are the scan's own: see real/CREDITS.txt.
 */
const TUNING = {
  folder: 'real/',
  /** What melanin and blood take from red, green and blue. */
  melanin: [0.155, 0.209, 0.325],
  /** The photographed man's own middle skin colour, as light. */
  middle: [0.62, 0.36, 0.28],
  /** How much of his unevenness is kept in brightness and in hue: brown skin shows blood less. */
  keep: { bright: 1.25, dark: 1.35, hue: 0.7 },
  /**
   * Brown skin is not one brown. Where it is darker (+) or lighter (-): place on the face, size (cm), melanin, blood. The
   * scanned man is too pale to show it, and without it flat light leaves one orange colour.
   */
  zones: [
    [2.9, 160.9, 1.7, 0.8, 0.26, 0.02],
    [2.6, 163.6, 2.2, 0.7, 0.2, 0],
    [0, 156.9, 2.6, 0.7, 0.16, 0],
    [2.9, 154.8, 0.9, 1.3, 0.2, 0],
    [0, 153.6, 2.2, 0.7, 0.14, 0],
    [0, 168.5, 5, 2.2, 0.13, 0],
    [7, 164.5, 1.8, 3.2, 0.22, 0],
    [4.2, 158.6, 2, 1.5, -0.12, 0.06],
    [0, 158.8, 1.3, 1, 0, 0.08],
  ],
  blood: [0.15, 1, 1.15],
  /** Soft shade where the hair begins, which no lamp here makes: how dark, and how wide (steps of blur). */
  hairline: { dark: 0.45, wide: 6, soft: 4 },
  /** Lips take less of the brown. */
  lips: 0.85,
  /** How much of the photographed man's pink the lips keep. On brown skin all of it looks like lipstick. */
  pink: 0.68,
  /** Melanin for Human Lab's skin tone: how much for 1, and how it grows. */
  tone: [0.36, 1.6],
  /**
   * A day of beard. Hair under the skin darkens it evenly and takes the warmth (`shade`), and on top stand the cut ends of
   * many fine hairs: cells per cm, how big and how dark they are. `cheek` is the upper edge: place on the
   * face from the mouth to the ear. `neck` is where it ends below.
   */
  beard: {
    shade: [0.64, 0.61, 0.65],
    ends: 10,
    size: [0.1, 0.17],
    long: 0.27,
    mean: 0.42,
    matt: 0.65,
    far: { middle: 2, radius: 10 },
    dark: 0.95,
    even: 0.5,
    cheek: [
      [2.6, 156.6],
      [3.8, 156.8],
      [5, 157.4],
      [6, 158.4],
      [6.9, 160.6],
    ],
    neck: [147.6, 150],
  },
  /** Brown that comes and goes: size (per cm), how much. Then small bumps in the skin: size (per picture), height (cm). */
  mottle: [
    [0.55, 0.16],
    [2.1, 0.14],
    [6, 0.1],
  ],
  bumps: [330, 0.004],
  /** The relief picture: cm for its full range. */
  relief: 0.065,
  /** How much of Human Lab's own carved relief stays, as slope. Its folds in expressions stay whole. */
  carved: 0.25,
  /** From where the scan's shine picture is dark to where it is bright. */
  rough: [0.64, 0.52],
  shine: [0.4, 0.6],
  /** Shine under the eyes, brightness under the hair, and the darkest that is left of the photographed eyebrows. */
  under: 0.2,
  scalp: 0.12,
  brow: -0.42,
  /** Between these heights his neck becomes Human Lab's body. */
  low: [146.5, 149.5],
};

/** Where a man's beard grows on the resting face, 0 to 1. */
function beardAt(T, p) {
  const x = T.abs(p.x);
  const { cheek, neck } = TUNING.beard;
  let top = T.float(cheek[0][1]);
  for (let i = 1; i < cheek.length; i++) {
    const [[a, b], [c, d]] = [cheek[i - 1], cheek[i]];
    top = top.add(
      x
        .sub(a)
        .div(c - a)
        .clamp(0, 1)
        .mul(d - b),
    );
  }
  const jaw = T.smoothstep(-1.3, 1.5, top.sub(p.y))
    .mul(T.smoothstep(...neck, p.y))
    .mul(T.smoothstep(0.5, 3, p.z));
  const lip = T.smoothstep(3.5, 2.1, x)
    .mul(T.smoothstep(159.2, 157.9, p.y))
    .mul(T.smoothstep(155, 156, p.y));
  // Not on the nose, which hangs over the lip.
  const nose = T.smoothstep(157.9, 158.4, p.y).mul(T.smoothstep(13.1, 13.6, p.z));
  // Few hairs grow beside the tuft under the lip.
  const bare = T.vec2(x.sub(1.5).div(0.7), p.y.sub(155.3).div(0.6));
  return T.max(jaw, lip.mul(nose.oneMinus())).mul(
    T.dot(bare, bare).negate().exp().mul(0.45).oneMinus(),
  );
}

/**
 * The cut ends of beard hairs, 0 to 1: short strokes that hang down, at most one in a cell of the resting face, fewer where
 * the beard is less `dense`. From far away, their average.
 */
function ends(T, p, dense) {
  const { size, far, long } = TUNING.beard;
  const round = T.vec2(T.atan(p.x, p.z.sub(far.middle)).mul(far.radius), p.y);
  let all = T.float(0);
  for (const [scale, turn] of [
    [1, 0.25],
    [1.27, -0.35],
    [0.83, 0.05],
  ]) {
    const [s, c] = [Math.sin(turn), Math.cos(turn)].map((v) => v * TUNING.beard.ends * scale);
    const q = T.vec2(round.x.mul(c).sub(round.y.mul(s)), round.x.mul(s).add(round.y.mul(c)));
    const cell = T.floor(q);
    const any = (a, b) => T.fract(T.sin(T.dot(cell, T.vec2(a, b))).mul(43758.5453));
    const off = T.fract(q)
      .sub(0.5)
      .sub(T.vec2(any(12.9898, 78.233), any(39.346, 11.135)).sub(0.5).mul(T.vec2(0.7, 0.3)))
      .toVar();
    // Each leans its own way.
    const lean = off.x.add(off.y.mul(any(5.713, 61.37).sub(0.5)));
    const r = T.mix(...size, any(73.156, 52.235));
    const soft = T.fwidth(q.x).max(T.fwidth(q.y)).max(0.06);
    const hair = T.smoothstep(r.add(soft), r.sub(soft), T.length(T.vec2(lean, off.y.mul(long))));
    const there = T.smoothstep(0, 0.12, dense.sub(any(26.651, 91.17)));
    const pale = T.mix(0.65, 1, any(47.13, 17.77));
    const mean = dense.min(1).mul(TUNING.beard.mean);
    all = T.max(all, T.mix(hair.mul(there).mul(pale), mean, T.smoothstep(0.35, 0.9, soft)));
  }
  return all;
}

/** The normal `n` with the fine relief `h` on it, a height in cm for a place `xy` in the picture. */
export function raised(T, n, xy, h) {
  const [dx, dy] = [T.dFdx(T.positionView), T.dFdy(T.positionView)];
  const h0 = h(xy).toVar();
  const [a, b] = [T.cross(dy, n), T.cross(n, dx)];
  const det = T.dot(dx, a).toVar();
  const slope = a
    .mul(h(xy.add(T.dFdx(xy))).sub(h0))
    .add(b.mul(h(xy.add(T.dFdy(xy))).sub(h0)))
    .mul(T.sign(det));
  return T.normalize(T.abs(det).max(1e-9).mul(n).sub(slope));
}

/**
 * Call once, in place of skin(): with both, the skin uses more pictures than a graphics card takes (16), and isn't drawn.
 * Returns null if the scan's pictures are missing, else set(look), with the shape of his lips as set.mouth.
 * In a look 1 is as photographed: `tone` (how brown, as Human Lab counts it), `colour` (how uneven), `beard`, `lips` (0.3 is usual),
 * `pores`,
 * `shine`, and `under`, what the light keeps of red, green and blue.
 * mark(i) gives point i of the head a number of its own, for paint on top. set.at has it as `mark`, with the place on the face.
 */
export async function real(human, { THREE, T }, mark) {
  const load = async (name, colour) => {
    const t = await new THREE.TextureLoader().loadAsync(TUNING.folder + name);
    t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const fitted = await fetch(`${TUNING.folder}fit.bin`);
  if (!fitted.ok) {
    console.warn('The scanned skin is not here, so he gets the made-up one.');
    return null;
  }
  const [skin, relief, shine, fit] = await Promise.all([
    load('skin.jpg', true),
    load('relief.jpg'),
    load('shine.jpg'),
    fitted.arrayBuffer().then((b) => new Float32Array(b)),
  ]);
  // The drawn head has its points in another order, and those on a seam twice.
  const { geo } = human.headPart;
  const rest = human.head.d.pos;
  const key = (a, i) =>
    `${a[i * 3].toFixed(4)},${a[i * 3 + 1].toFixed(4)},${a[i * 3 + 2].toFixed(4)}`;
  const index = new Map();
  for (let i = 0; i < human.head.n; i++) index.set(key(rest, i), i);
  const rp = geo.attributes.rp.array;
  // Both share one buffer, because a graphics card takes eight of them and Human Lab's head already uses eight.
  const wide = mark ? 7 : 6;
  const both = new Float32Array((rp.length / 3) * wide);
  for (let i = 0; i < rp.length / 3; i++) {
    both.set(rp.subarray(i * 3, i * 3 + 3), i * wide);
    const k = index.get(key(rp, i));
    if (k === undefined) continue;
    both.set(fit.subarray(k * 3, k * 3 + 3), i * wide + 3);
    if (mark) both[i * wide + 6] = mark(k);
  }
  const buffer = new THREE.InterleavedBuffer(both, wide);
  geo.setAttribute('rp', new THREE.InterleavedBufferAttribute(buffer, 3, 0));
  geo.setAttribute('scan', new THREE.InterleavedBufferAttribute(buffer, wide - 3, 3));

  const [melanin, colour, beard, pores, gloss, pink] = Array.from({ length: 6 }, () =>
    T.uniform(1),
  );
  const tint = T.uniform(new THREE.Vector3(1, 1, 1));
  const c3 = (c) => T.vec3(...c);
  const mat = human.headPart.mesh.material;
  const at = T.attribute('scan', mark ? 'vec4' : 'vec3').toVarying();
  const xy = T.vec2(at.x, at.y.oneMinus());
  const p = T.attribute('rp', 'vec3').toVarying();
  const fld = T.attribute('fld', 'vec4').toVarying();
  const [wet, lip] = [fld.w, T.smoothstep(0.1, 0.7, fld.z)];
  // Where the scan has nothing, high on the scalp and at the back, he gets its plain colour. The body starts below.
  const all = T.smoothstep(...TUNING.low, p.y);
  // Behind the cheeks the picture is stretched, and drew stripes in his ears.
  const fits = at.z.clamp(0, 1).mul(T.smoothstep(2, 3.8, p.z));
  const here = all.mul(fits);
  const S = T.texture(shine, xy).r;
  const [picture, bumps] = [T.texture(skin, xy), T.texture(relief, xy)];

  const below = mat.colorNode;
  mat.colorNode = T.Fn(() => {
    const photo = picture.rgb.max(0.002);
    const off = photo.div(c3(TUNING.middle)).log().toVar();
    const grey = off.dot(T.vec3(1 / 3)).toVar();
    const hairy = beardAt(T, p)
      .mul(T.smoothstep(0.45, 0.85, fld.z).oneMinus())
      .mul(beard)
      .toVar();
    // Under the beard shadow his own blotches would look like gaps in it.
    const dark = T.mix(1, TUNING.beard.even, hairy.min(1)).mul(TUNING.keep.dark);
    off.assign(
      off
        .sub(grey)
        .mul(T.mix(colour.mul(TUNING.keep.hue), pink, lip))
        .add(
          grey.mul(T.mix(TUNING.keep.bright, dark, grey.lessThan(0).toFloat().mul(lip.oneMinus()))),
        ),
    );
    // His own eyebrows are hairs of their own. The photographed ones only show through as a soft shade.
    const brow = T.length(T.vec2(T.abs(p.x).sub(4.2).div(3.6), p.y.sub(164.8).div(1.6)));
    off.assign(T.mix(off.max(TUNING.brow), off, T.smoothstep(0.85, 1.1, brow)));
    const [more, blood] = [T.float(1).toVar(), T.float(0).toVar()];
    for (const [x, y, w, h, brown, red] of TUNING.zones) {
      const far = T.vec2(T.abs(p.x).sub(x).div(w), p.y.sub(y).div(h));
      const near = T.dot(far, far)
        .negate()
        .exp()
        .mul(T.smoothstep(2, 6, p.z));
      if (brown) more.addAssign(near.mul(brown));
      if (red) blood.addAssign(near.mul(red));
    }
    for (const [size, much] of TUNING.mottle)
      more.addAssign(T.mx_noise_float(p.mul(size)).mul(much).mul(colour));
    const c = c3(TUNING.middle)
      .mul(
        off
          .mul(fits)
          .sub(
            c3(TUNING.melanin)
              .mul(melanin.mul(more))
              .mul(T.mix(1, TUNING.lips, lip)),
          )
          .exp(),
      )
      .mul(tint)
      .mul(c3(TUNING.blood).mul(blood).negate().exp())
      .toVar();
    c.mulAssign(T.mix(T.vec3(1), c3(TUNING.beard.shade), hairy.min(1.1)));
    c.mulAssign(ends(T, p, hairy).mul(TUNING.beard.dark).oneMinus());
    // Human Lab's own map of where hair grows on the head. Under it the skin is dark.
    const scalp = T.texture(human.X.c, T.uv().mul(2)).bias(TUNING.hairline.soft).b;
    const edge = T.texture(human.X.c, T.uv().mul(2)).bias(TUNING.hairline.wide).b;
    c.mulAssign(T.smoothstep(0.05, 0.9, edge).mul(TUNING.hairline.dark).oneMinus());
    c.mulAssign(T.mix(1, TUNING.scalp, T.smoothstep(0.45, 0.98, scalp)));
    c.mulAssign(T.mix(T.vec3(1), T.vec3(0.3, 0.3, 0.3), wet.mul(0.8)));
    return T.vec4(T.mix(below.rgb, c, all), 1);
  })();
  mat.roughnessNode = T.mix(T.float(mat.roughnessNode), T.mix(...TUNING.rough, S), here);
  // Hair ends break up the shine, which looked like wet streaks beside the mouth.
  const matt = beardAt(T, p).mul(beard).mul(TUNING.beard.matt).oneMinus();
  // The thin skin under the eyes shone like tears.
  const under = T.length(T.vec2(T.abs(p.x).sub(2.9).div(2.2), p.y.sub(160.4).div(1.5)));
  const dry = T.mix(TUNING.under, 1, T.smoothstep(0.5, 1.4, under));
  mat.hl.spec = T.mix(
    mat.hl.spec,
    T.mix(...TUNING.shine, S)
      .mul(gloss)
      .mul(matt)
      .mul(dry),
    here,
  );
  const before = mat.normalNode;
  mat.normalNode = T.Fn(() => {
    const made = T.vec3(before).toVar();
    const n = T.vec3(before).toVar();
    // The scanned man's eyes are shut, so the folds of his lids don't fit open ones.
    const calm = T.smoothstep(
      0.8,
      1.9,
      T.length(T.vec2(T.abs(p.x).sub(3.1).div(1.5), p.y.sub(162))),
    );
    const h = (q) =>
      bumps
        .sample(q)
        .r.mul(TUNING.relief)
        .add(T.mx_noise_float(q.mul(TUNING.bumps[0])).mul(TUNING.bumps[1]))
        .mul(pores)
        .mul(calm);
    const fine = raised(T, n, xy, h);
    return T.normalize(T.mix(made, fine, here));
  })();
  mat.needsUpdate = true;
  const set = (look = {}) => {
    human.u.relief.value = TUNING.carved;
    // The painted stubble and brows of Human Lab are replaced.
    human.u.stubble.value = 0;
    human.u.browShade.value = 0;
    human.stage.sss.value = look.soft ?? 1;
    melanin.value = TUNING.tone[0] * (look.tone ?? 1) ** TUNING.tone[1];
    colour.value = look.colour ?? 1;
    beard.value = look.beard ?? 1;
    pores.value = look.pores ?? 1;
    pink.value = ((look.lips ?? 0.3) / 0.3) * TUNING.pink;
    gloss.value = look.shine ?? 1;
    tint.value.set(...(look.under ?? [1, 1, 1]));
  };
  // The shape of his lips, for aging().
  const lips = await fetch(`${TUNING.folder}lips.bin`);
  set.mouth = lips.ok ? new Float32Array(await lips.arrayBuffer()) : null;
  set.at = { p, fld, mark: at.w };
  return set;
}
