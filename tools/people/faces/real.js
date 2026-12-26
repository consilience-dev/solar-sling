/**
 * Skin and lips from photographs of a real man. A scanned head was fitted to this one once (each point of his head knows
 * its place in the scan's pictures), so its pores, beard shadow, soft lips and uneven colour are drawn on him as they were
 * photographed. Only the shade of brown is made here. The pictures are not in this repository: see README.
 */
const TUNING = {
  folder: 'real/',
  /** What melanin and blood take from red, green and blue. */
  melanin: [0.36, 0.52, 0.78],
  /** The photographed man's own middle skin colour, as light. */
  middle: [0.62, 0.36, 0.28],
  /** How much of his unevenness is kept in brightness and in hue: brown skin shows blood less. */
  keep: { bright: 1, dark: 1.3, hue: 0.7 },
  /** Lips take less of the brown. */
  lips: 0.72,
  /** The relief picture: cm for its full range, and the picture's height range. */
  relief: 0.05,
  /** How much of Human Lab's own carved relief stays, as slope. Its folds in expressions stay whole. */
  carved: 0.25,
  rough: [0.64, 0.52],
  shine: [0.4, 0.6],
  under: 0.35,
  low: [146.5, 149.5],
};

/**
 * Call once, before anything else wraps the skin's material, and once more with the result of `skin()` in place.
 * Returns set(look): `on` 0 to 1, `melanin`, `relief`, `shine`.
 */
export async function real(human, { THREE, T }, own) {
  const load = async (name, colour) => {
    const t = await new THREE.TextureLoader().loadAsync(TUNING.folder + name);
    t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const [skin, relief, shine, fit] = await Promise.all([
    load('skin.jpg', true),
    load('relief.jpg'),
    load('shine.jpg'),
    fetch(`${TUNING.folder}fit.bin`).then(async (r) => new Float32Array(await r.arrayBuffer())),
  ]);
  // The drawn head has its points in another order, and those on a seam twice.
  const { geo } = human.headPart;
  const rest = human.head.d.pos;
  const key = (a, i) => `${a[i * 3].toFixed(4)},${a[i * 3 + 1].toFixed(4)},${a[i * 3 + 2].toFixed(4)}`;
  const index = new Map();
  for (let i = 0; i < human.head.n; i++) index.set(key(rest, i), i);
  const rp = geo.attributes.rp.array;
  const place = new Float32Array(rp.length);
  for (let i = 0; i < rp.length / 3; i++) {
    const k = index.get(key(rp, i));
    if (k !== undefined) place.set(fit.subarray(k * 3, k * 3 + 3), i * 3);
  }
  geo.setAttribute('scan', new THREE.BufferAttribute(place, 3));

  const u = { on: T.uniform(1), melanin: T.uniform(1), relief: T.uniform(1), shine: T.uniform(1) };
  const c3 = (c) => T.vec3(...c);
  const mat = human.headPart.mesh.material;
  const at = T.attribute('scan', 'vec3').toVarying();
  const xy = T.vec2(at.x, at.y.oneMinus());
  const p = T.attribute('rp', 'vec3').toVarying();
  const fld = T.attribute('fld', 'vec4').toVarying();
  const [wet, lip] = [fld.w, T.smoothstep(0.1, 0.7, fld.z)];
  // Where the scan has nothing, high on the scalp and at the back, he gets its plain colour. The body starts below.
  const all = T.smoothstep(...TUNING.low, p.y).mul(u.on);
  const here = all.mul(at.z.clamp(0, 1));
  const S = T.texture(shine, xy).r;

  const colour = mat.colorNode;
  mat.colorNode = T.Fn(() => {
    const photo = T.texture(skin, xy).rgb.max(0.002);
    const off = photo.div(c3(TUNING.middle)).log().toVar();
    const grey = off.dot(T.vec3(1 / 3)).toVar();
    off.assign(
      off
        .sub(grey)
        .mul(TUNING.keep.hue)
        .add(grey.mul(T.mix(TUNING.keep.bright, TUNING.keep.dark, grey.lessThan(0).toFloat().mul(lip.oneMinus())))),
    );
    const c = c3(TUNING.middle)
      .mul(off.mul(at.z.clamp(0, 1)).sub(c3(TUNING.melanin).mul(u.melanin).mul(T.mix(1, TUNING.lips, lip))).exp())
      .toVar();
    c.mulAssign(T.mix(T.vec3(1), T.vec3(0.3, 0.3, 0.3), wet.mul(0.8)));
    return T.vec4(T.mix(colour.rgb, c, all), 1);
  })();
  mat.roughnessNode = T.mix(T.float(mat.roughnessNode), T.mix(...TUNING.rough, S), here);
  // The thin skin under the eyes shone like tears.
  const under = T.length(T.vec2(T.abs(p.x).sub(2.9).div(2.2), p.y.sub(160.4).div(1.5)));
  const dry = T.mix(TUNING.under, 1, T.smoothstep(0.5, 1.4, under));
  mat.hl.spec = T.mix(mat.hl.spec, T.mix(...TUNING.shine, S).mul(u.shine).mul(dry), here);
  const before = mat.normalNode;
  mat.normalNode = T.Fn(() => {
    const made = T.vec3(before).toVar();
    const n = T.vec3(own.normal).toVar();
    // The scanned man's eyes are shut, so the folds of his lids don't fit open ones.
    const calm = T.smoothstep(0.8, 1.9, T.length(T.vec2(T.abs(p.x).sub(3.1).div(1.5), p.y.sub(162))));
    const h = (q) => T.texture(relief, q).r.mul(TUNING.relief).mul(u.relief).mul(calm);
    const [dx, dy] = [T.dFdx(T.positionView), T.dFdy(T.positionView)];
    const [sx, sy] = [T.dFdx(xy), T.dFdy(xy)];
    const h0 = h(xy).toVar();
    const [a, b] = [T.cross(dy, n), T.cross(n, dx)];
    const det = T.dot(dx, a).toVar();
    const slope = a
      .mul(h(xy.add(sx)).sub(h0))
      .add(b.mul(h(xy.add(sy)).sub(h0)))
      .mul(T.sign(det));
    const fine = T.normalize(T.abs(det).max(1e-9).mul(n).sub(slope));
    return T.normalize(T.mix(made, fine, here));
  })();
  mat.needsUpdate = true;
  return (look = {}) => {
    u.on.value = look.on ?? 1;
    if (u.on.value) human.u.relief.value = look.carved ?? TUNING.carved;
    u.melanin.value = look.melanin ?? 1;
    u.relief.value = look.relief ?? 1;
    u.shine.value = look.shine ?? 1;
  };
}
