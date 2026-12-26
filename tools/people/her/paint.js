/**
 * What her own face needs on top of the scanned skin: the shade of thick brows on the skin, dark lash lines, tired red under
 * the eyes, a warm nose, and lips of dusty rose. Places are cm on Human Lab's resting face, mirrored left and right.
 */
export const TUNING = {
  /** Between these heights the drawn face goes over into her body (cm). */
  low: [145.2, 147],
  /** The rims of the lids on the drawn face: so many rings of points, faded over so many, keep so much of the colour. */
  rim: [2, 2.5, [0.34, 0.24, 0.22]],
  /** The upper edge lies in the dark of the lashes: what is left of its light. */
  dark: 0.22,
  /** The hollows of her nose: the middle of one, how far it reaches to every side (cm), and the light that is left in it. */
  hollow: {
    at: [0.86, 158.6, 13.86],
    size: [0.33, 0.22, 0.62],
    edge: [1.2, 0.75],
    keep: [0.03, 0.02, 0.02],
  },
  /** Where her skin has no shine, near the hair: from which height and how far to the side (cm), and how rough it is there. */
  dull: { from: { top: [165.8, 167.3], side: [4.8, 6] }, rough: 0.85, shine: 0.25 },
  /** Between nose and lip the scanned skin is squeezed, and its pores turn into wrinkles: how wide, from where to where in height, how much of it goes (cm). */
  calm: { wide: [2.6, 1.7], low: [156.5, 156.9], high: [159.2, 158.7], much: 0.85 },
  /** How much light shines red through her ears. */
  glow: 0.2,
  /** The wet edge of the lids, as light. */
  wet: [0.1, 0.045, 0.038],
  /** The middle of a brow from the nose outwards: [x, y, half its height]. Measured on the drawing. */
  brow: [
    [1.1, 164.12, 0.42],
    [1.85, 164.08, 0.44],
    [2.5, 163.9, 0.58],
    [3.35, 163.9, 0.62],
    [4.6, 164.18, 0.68],
    [5.2, 164.05, 0.56],
    [5.7, 163.85, 0.36],
    [6.1, 163.62, 0.07],
  ],
  /** Skin under the brows: what it keeps of its colour, and how soft the edge is (parts of the height). */
  under: { color: [0.34, 0.27, 0.25], edge: [1.2, 0.3] },
  /**
   * Lash lines and lids, by rings of points around the eye: [the darkest ring, how many rings it fades over, what is left of the
   * colour].
   */
  lids: {
    upper: [
      [4, 4.5, [0.1, 0.07, 0.07]],
      [10, 7, [0.72, 0.55, 0.52]],
    ],
    lower: [
      [3, 3, [0.3, 0.2, 0.18]],
      [10, 7, [0.78, 0.56, 0.54]],
    ],
    rings: 26,
  },
  /** Places with a shade of their own: x, y, half width, half height, what is left of red, green and blue. */
  zones: [
    [1.75, 162.95, 0.75, 0.95, [0.66, 0.56, 0.52]],
    [3.2, 160.85, 1.5, 0.5, [0.84, 0.72, 0.7]],
    [0, 158.9, 1.25, 1.35, [1.02, 0.84, 0.86]],
    [4.4, 159.4, 1.7, 1.3, [1.0, 0.9, 0.92]],
    [0, 154.35, 1.5, 0.35, [0.68, 0.6, 0.58]],
    [2.95, 155.35, 0.45, 0.45, [0.8, 0.7, 0.68]],
    [5.6, 156.4, 1.6, 2.2, [0.86, 0.8, 0.78]],
  ],
  /** Lips against the skin beside them, dry lines across them, and their shine. */
  lips: { upper: [0.84, 0.72, 0.84], lower: [1.12, 0.94, 1.08], seam: 155.75, rough: 0.42 },
};

/** The number of each point for the lids: 1 at the edge of the upper lid, -1 at the lower, 0 far from the eye. */
export function lidMark(head) {
  const { re, rimL, rimR, pos } = head.d;
  const line = [rimR, rimL].map((rim) => {
    const v = Array.from(rim, (i) => [pos[i * 3], pos[i * 3 + 1]]).sort((a, b) => a[0] - b[0]);
    const [a, b] = [v[0], v.at(-1)];
    return (x) => a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
  });
  const { rings } = TUNING.lids;
  return (i) => {
    const y = line[pos[i * 3] > 0 ? 1 : 0](pos[i * 3]);
    const near = Math.max(0, 1 - re[i] / rings);
    return pos[i * 3 + 1] > y ? near : -near;
  };
}

/** Her face as it was drawn: a picture in the layout of Human Lab's own head pictures. The wet edge of the lids is painted plain. */
export function portrait(human, { T }, picture, { p, fld, mark }) {
  const mat = human.headPart.mesh.material;
  const own = mat.colorNode;
  const { at, size, edge: rim } = TUNING.hollow;
  const inside = T.vec3(T.abs(p.x), p.y, p.z).sub(T.vec3(...at));
  const hollow = T.smoothstep(...rim, inside.div(T.vec3(...size)).length());
  mat.colorNode = T.Fn(() => {
    const drawn = T.texture(picture, T.uv().mul(2)).rgb;
    const wet = T.vec3(...TUNING.wet).mul(T.mix(1, TUNING.dark, T.smoothstep(0, 0.4, mark)));
    const skin = T.mix(drawn, wet, fld.w).toVar();
    const ring = T.abs(mark).oneMinus().mul(TUNING.lids.rings);
    const [near, wide, keep] = TUNING.rim;
    const edge = T.smoothstep(near + wide, near, ring);
    skin.mulAssign(T.mix(T.vec3(1), T.vec3(...keep), edge));
    skin.mulAssign(T.mix(T.vec3(1), T.vec3(...TUNING.hollow.keep), hollow));
    return T.vec4(T.mix(own.rgb, skin, T.smoothstep(...TUNING.low, p.y)), 1);
  })();
  // The scanned man's shine is that of a bald head: at her hairline and temples it glitters.
  const { from, rough, shine } = TUNING.dull;
  const dull = T.max(
    T.smoothstep(...from.top, p.y),
    T.smoothstep(...from.side, T.abs(p.x)),
  ).toVar();
  mat.roughnessNode = T.mix(T.float(mat.roughnessNode), T.float(rough), dull);
  mat.hl.spec = T.float(mat.hl.spec)
    .mul(T.mix(1, shine, dull))
    .mul(hollow.oneMinus());
  mat.hl.extra = mat.hl.extra.mul(TUNING.glow);
  const { wide: broad, low, high, much } = TUNING.calm;
  const calm = T.smoothstep(...broad, T.abs(p.x))
    .mul(T.smoothstep(...low, p.y))
    .mul(T.smoothstep(...high, p.y))
    .mul(T.smoothstep(11, 12.5, p.z))
    .mul(much);
  mat.normalNode = T.mix(T.vec3(mat.normalNode), T.normalView, calm).normalize();
  mat.needsUpdate = true;
}

/** Puts the paint on. `at` comes from real(). */
export function paint(human, { T }, { p, fld, mark }) {
  const mat = human.headPart.mesh.material;
  const own = mat.colorNode;
  const v3 = (c) => T.vec3(...c);
  const lip = T.smoothstep(0.1, 0.6, fld.z);
  mat.colorNode = T.Fn(() => {
    const c = own.rgb.toVar();
    const x = T.abs(p.x).toVar();
    const front = T.smoothstep(4, 7, p.z);
    const skin = lip.oneMinus().toVar();
    for (const [cx, cy, w, h, keep] of TUNING.zones) {
      const d = T.vec2(x.sub(cx).div(w), p.y.sub(cy).div(h));
      const near = T.dot(d, d).negate().exp().mul(front).mul(skin);
      c.mulAssign(T.mix(T.vec3(1), v3(keep), near));
    }
    const ring = T.abs(mark).oneMinus().mul(TUNING.lids.rings);
    for (const [kind, side] of [
      ['upper', T.step(0, mark)],
      ['lower', T.step(mark, 0)],
    ])
      for (const [at, wide, keep] of TUNING.lids[kind]) {
        const d = ring.sub(at).div(wide);
        const near = d.mul(d).negate().exp().mul(side).mul(front);
        c.mulAssign(T.mix(T.vec3(1), v3(keep), near));
      }
    const line = TUNING.brow;
    let [y, half] = [T.float(line[0][1]), T.float(line[0][2])];
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      const f = x
        .sub(a[0])
        .div(b[0] - a[0])
        .clamp(0, 1);
      y = y.add(f.mul(b[1] - a[1]));
      half = half.add(f.mul(b[2] - a[2]));
    }
    const { edge, color } = TUNING.under;
    const brow = T.smoothstep(...edge, T.abs(p.y.sub(y)).div(half))
      .mul(T.smoothstep(line[0][0] - 0.1, line[0][0] + 0.9, x))
      .mul(T.smoothstep(line.at(-1)[0], line.at(-1)[0] - 0.8, x))
      .mul(front);
    c.mulAssign(T.mix(T.vec3(1), v3(color), brow));
    const { upper, lower, seam } = TUNING.lips;
    const low = T.smoothstep(seam + 0.12, seam - 0.12, p.y);
    c.mulAssign(T.mix(T.vec3(1), T.mix(v3(upper), v3(lower), low), lip));
    return T.vec4(c, 1);
  })();
  mat.needsUpdate = true;
}
