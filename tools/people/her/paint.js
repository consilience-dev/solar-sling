/**
 * What her own face needs on top of the scanned skin: the shade of thick brows on the skin, dark lash lines, tired red under
 * the eyes, a warm nose, and lips of dusty rose. Places are cm on Human Lab's resting face, mirrored left and right.
 */
export const TUNING = {
  /** Between these heights the drawn face goes over into her body (cm). */
  low: [145.2, 147],
  /** The hollows of her nose: the middle of one, how far it reaches to every side (cm), and the light that is left in it. */
  hollow: {
    at: [0.76, 158.5, 13.93],
    size: [0.33, 0.2, 0.5],
    edge: [1.2, 0.75],
    keep: [0.6, 0.6, 0.6],
  },
  /** Where her skin has no shine, near the hair: from which height and how far to the side (cm), and how rough it is there. */
  dull: { from: { top: [165.8, 167.3], side: [4.8, 6] }, rough: 0.85, shine: 0.25 },
  /** Human Lab adds a second shine to skin, sharp as a mirror's, which breaks into white dots. Hers is soft: its share, how rough it is against the first, and what the skin throws back. */
  sheen: { share: 0.3, rough: 0.7, back: 0.028 },
  /** Her skin is nowhere smoother than this. */
  even: 0.5,
  /** Where her skin shines a little: x, y, half width, half height (cm), how much more than elsewhere, how rough it is there, and how much paler the paint is. */
  shine: [
    [0.3, 159.9, 0.6, 0.5, 7, 0.44, 0.12],
    [0.98, 159.88, 0.35, 0.22, 1, 0.46, 0.14],
    [4.6, 159.8, 1.25, 0.85, 40, 0.6, 0.03],
    [3.2, 160.3, 0.7, 1, -0.35, 0.56, 0],
    [0, 152.9, 1.3, 0.7, -0.15, 0.56, 0],
  ],
  /** Seen from the side, the inner cheek mirrors the room in a white streak: middle and reach (cm), how flat one must look along the skin (cosine), and what is left of the shine then. */
  graze: { at: [3.2, 159.3], size: [1.5, 2.2], flat: [0.75, 0.15], keep: 0.25 },
  /** Seen from the front her temples turn away into the shade of her hair: middle and reach (cm), how flat one looks along the skin there (cosine), and what is left of the colour. */
  temple: { at: [6.4, 161.6], size: [1.7, 3.2], flat: [0.74, 0.25], keep: 0.6 },
  /** Between nose and lip the scanned skin is squeezed, and its pores turn into wrinkles: how wide, from where to where in height, how much of it goes (cm). */
  calm: { wide: [2.6, 1.7], low: [156.5, 156.9], high: [159.2, 158.7], much: 0.85 },
  /** Her skin is smoother than the scanned one: how much of its relief goes on the face, and on the neck, between which heights (cm). */
  smooth: { face: 0.5, neck: 0.88, from: [154, 151.5] },
  /** The baked shade and relief of Human Lab's own ear do not fit the folds of hers, which have theirs in the paint: from which mark of the ear on they go. */
  ear: [0.1, 0.5],
  /** How much light shines red through her ears, and the most it can be: at the very edge the card reckons with an ear thinner than nothing, which gave white dots. */
  glow: 0.2,
  most: [0.3, 0.13, 0.1],
  /** The wet edge of the lids, as light, and what is left of it on the upper lid. */
  wet: [0.1, 0.045, 0.038],
  dark: 0.22,
  /** The middle of a brow from the nose outwards: [x, y, half its height]. Measured on the drawing. */
  brow: [
    [0.95, 164.5, 0.5],
    [1.5, 164.52, 0.58],
    [2.1, 164.52, 0.6],
    [2.8, 164.56, 0.66],
    [3.5, 164.64, 0.65],
    [4, 164.76, 0.58],
    [4.45, 164.88, 0.5],
    [4.9, 164.9, 0.42],
    [5.25, 164.72, 0.33],
    [5.55, 164.45, 0.26],
    [5.85, 164.1, 0.19],
    [6.15, 163.8, 0.12],
    [6.4, 163.6, 0.06],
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

/** The light that comes red through thin skin, never more than `most`. */
export const through = (light, most) => light.mul(TUNING.glow).min(most);

/** The light on her skin as Human Lab works it out, with a softer second shine. */
function sheen(mat, { T, SkinLighting }) {
  const { share, rough, back } = TUNING.sheen;
  mat.setupLightingModel = () => {
    const model = new SkinLighting(mat.hl);
    model.direct = ({ lightDirection, lightColor, reflectedLight }) => {
      const lit = T.dot(T.normalView, lightDirection).clamp().mul(lightColor).toVar();
      const shine = (roughness) =>
        T.BRDF_GGX({ lightDirection, f0: T.vec3(back), f90: T.float(1), roughness });
      reflectedLight.directDiffuse.addAssign(lit.mul(T.diffuseColor.rgb).mul(1 / Math.PI));
      reflectedLight.directSpecular.addAssign(
        lit.mul(T.mix(shine(T.roughness), shine(T.roughness.mul(rough)), share)).mul(mat.hl.spec),
      );
    };
    return model;
  };
}

/** Her face as it was drawn: a picture in the layout of Human Lab's own head pictures. The wet edge of the lids is painted plain. */
export function portrait(human, tools, picture, { p, fld, mark }) {
  const { T } = tools;
  const mat = human.headPart.mesh.material;
  sheen(mat, tools);
  const own = mat.colorNode;
  const { at, size, edge: rim } = TUNING.hollow;
  const inside = T.vec3(T.abs(p.x), p.y, p.z).sub(T.vec3(...at));
  const hollow = T.smoothstep(...rim, inside.div(T.vec3(...size)).length());
  mat.colorNode = T.Fn(() => {
    const drawn = T.texture(picture, T.uv().mul(2)).rgb;
    // The upper edge lies in the dark of the lashes.
    const wet = T.vec3(...TUNING.wet).mul(T.mix(1, TUNING.dark, T.smoothstep(0, 0.4, mark)));
    const skin = T.mix(drawn, wet, fld.w).toVar();
    skin.mulAssign(T.mix(T.vec3(1), T.vec3(...TUNING.hollow.keep), hollow));
    return T.vec4(T.mix(own.rgb, skin, T.smoothstep(...TUNING.low, p.y)), 1);
  })();
  // The scanned man's shine is that of a bald head: at her hairline and temples it glitters.
  const { from, rough, shine } = TUNING.dull;
  const dull = T.max(
    T.smoothstep(...from.top, p.y),
    T.smoothstep(...from.side, T.abs(p.x)),
  ).toVar();
  mat.roughnessNode = T.mix(T.float(mat.roughnessNode).max(TUNING.even), T.float(rough), dull);
  mat.hl.spec = T.float(mat.hl.spec)
    .mul(T.mix(1, shine, dull))
    .mul(hollow.oneMinus());
  let [glow, pale] = [T.float(0), T.float(1)];
  for (const [x, y, w, h, more, smooth, light] of TUNING.shine) {
    const at = T.vec2(T.abs(p.x).sub(x).div(w), p.y.sub(y).div(h));
    const near = T.dot(at, at)
      .negate()
      .exp()
      .mul(T.smoothstep(4, 7, p.z))
      .toVar();
    mat.hl.spec = mat.hl.spec.mul(near.mul(more).add(1));
    mat.roughnessNode = T.mix(mat.roughnessNode, smooth, near);
    glow = T.max(glow, near);
    pale = pale.add(near.mul(light));
  }
  mat.colorNode = T.vec4(mat.colorNode.rgb.mul(pale), 1);
  const facing = T.dot(T.normalView, T.positionViewDirection).toVar();
  /** What is left at a place when one looks along the skin. */
  const along = ({ at, size, flat, keep }) => {
    const off = T.vec2(T.abs(p.x), p.y)
      .sub(T.vec2(...at))
      .div(T.vec2(...size));
    return T.mix(
      1,
      keep,
      T.dot(off, off)
        .negate()
        .exp()
        .mul(T.smoothstep(...flat, facing)),
    );
  };
  const matt = T.mix(1, along(TUNING.graze), T.smoothstep(4, 7, p.z)).toVar();
  mat.colorNode = T.vec4(mat.colorNode.rgb.mul(along(TUNING.temple)), 1);
  mat.hl.spec = mat.hl.spec.mul(matt);
  mat.hl.extra = through(mat.hl.extra, T.vec3(...TUNING.most));
  const { wide: broad, low, high, much } = TUNING.calm;
  const { face, neck, from: below } = TUNING.smooth;
  const lip = T.smoothstep(...broad, T.abs(p.x))
    .mul(T.smoothstep(...low, p.y))
    .mul(T.smoothstep(...high, p.y))
    .mul(T.smoothstep(11, 12.5, p.z))
    .mul(much);
  const throat = T.smoothstep(...below, p.y).toVar();
  const calm = T.max(lip, T.mix(T.mix(face, neck, glow), neck, throat));
  // The baked shade under the jaw belongs to the scanned man's neck, and hers bends elsewhere.
  const ear = T.smoothstep(...TUNING.ear, fld.y).toVar();
  const plain = T.max(throat, ear);
  mat.aoNode = T.mix(T.float(mat.aoNode), 1, plain);
  mat.hl.cavity = T.mix(T.float(mat.hl.cavity), 1, plain).mul(matt);
  mat.normalNode = T.mix(T.vec3(mat.normalNode), T.normalView, T.max(calm, ear)).normalize();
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
