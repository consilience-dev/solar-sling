/**
 * Skin and lips from photographs of a real man. A scanned head was fitted to this one once (each point of his head knows
 * its place in the scan's pictures), so its pores, beard shadow, soft lips and uneven colour are drawn on him as they were
 * photographed. Only the shade of brown is made here. The pictures are not in this repository: see README.
 */
const TUNING = {
  folder: 'real/',
  /** What melanin and blood take from red, green and blue. */
  melanin: [0.14, 0.21, 0.38],
  /** The photographed man's own middle skin colour, as light. */
  middle: [0.62, 0.36, 0.28],
  /** How much of his unevenness is kept in brightness and in hue: brown skin shows blood less. */
  keep: { bright: 1, dark: 1.3, hue: 0.9 },
  /** Lips take less of the brown. */
  lips: 0.85,
  /** How much of the photographed man's pink the lips keep. On brown skin all of it looks like lipstick. */
  pink: 0.5,
  /** Melanin for Human Lab's skin tone: how much for 1, and how it grows. */
  tone: [0.36, 1.6],
  /** Between these heights the beard shadow ends. */
  beard: [156.5, 158],
  /** The relief picture: cm for its full range. */
  relief: 0.05,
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
 * Returns null if the scan's pictures are missing, else:
 * Returns set(look). 1 is as photographed: `tone` (how brown, as Human Lab counts it), `colour` (how uneven), `beard`, `lips` (0.3 is usual),
 * `pores`,
 * `shine`, and `under`, what the light keeps of red, green and blue.
 */
export async function real(human, { THREE, T }) {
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
  const both = new Float32Array(rp.length * 2);
  for (let i = 0; i < rp.length / 3; i++) {
    both.set(rp.subarray(i * 3, i * 3 + 3), i * 6);
    const k = index.get(key(rp, i));
    if (k !== undefined) both.set(fit.subarray(k * 3, k * 3 + 3), i * 6 + 3);
  }
  const buffer = new THREE.InterleavedBuffer(both, 6);
  geo.setAttribute('rp', new THREE.InterleavedBufferAttribute(buffer, 3, 0));
  geo.setAttribute('scan', new THREE.InterleavedBufferAttribute(buffer, 3, 3));

  const [melanin, colour, beard, pores, gloss, pink] = Array.from({ length: 6 }, () =>
    T.uniform(1),
  );
  const tint = T.uniform(new THREE.Vector3(1, 1, 1));
  const c3 = (c) => T.vec3(...c);
  const mat = human.headPart.mesh.material;
  const at = T.attribute('scan', 'vec3').toVarying();
  const xy = T.vec2(at.x, at.y.oneMinus());
  const p = T.attribute('rp', 'vec3').toVarying();
  const fld = T.attribute('fld', 'vec4').toVarying();
  const [wet, lip] = [fld.w, T.smoothstep(0.1, 0.7, fld.z)];
  // Where the scan has nothing, high on the scalp and at the back, he gets its plain colour. The body starts below.
  const all = T.smoothstep(...TUNING.low, p.y);
  const here = all.mul(at.z.clamp(0, 1));
  const S = T.texture(shine, xy).r;

  const below = mat.colorNode;
  mat.colorNode = T.Fn(() => {
    const photo = T.texture(skin, xy).rgb.max(0.002);
    const off = photo.div(c3(TUNING.middle)).log().toVar();
    const grey = off.dot(T.vec3(1 / 3)).toVar();
    const above = T.smoothstep(...TUNING.beard, p.y);
    const dark = T.mix(beard, 1, above).mul(TUNING.keep.dark);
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
    const c = c3(TUNING.middle)
      .mul(
        off
          .mul(at.z.clamp(0, 1))
          .sub(
            c3(TUNING.melanin)
              .mul(melanin)
              .mul(T.mix(1, TUNING.lips, lip)),
          )
          .exp(),
      )
      .mul(tint)
      .toVar();
    // Human Lab's own map of where hair grows on the head. Under it the skin is dark.
    const scalp = T.texture(human.X.c, T.uv().mul(2)).b;
    c.mulAssign(T.mix(1, TUNING.scalp, scalp.mul(T.smoothstep(0.85, 0.95, scalp))));
    c.mulAssign(T.mix(T.vec3(1), T.vec3(0.3, 0.3, 0.3), wet.mul(0.8)));
    return T.vec4(T.mix(below.rgb, c, all), 1);
  })();
  mat.roughnessNode = T.mix(T.float(mat.roughnessNode), T.mix(...TUNING.rough, S), here);
  // The thin skin under the eyes shone like tears.
  const under = T.length(T.vec2(T.abs(p.x).sub(2.9).div(2.2), p.y.sub(160.4).div(1.5)));
  const dry = T.mix(TUNING.under, 1, T.smoothstep(0.5, 1.4, under));
  mat.hl.spec = T.mix(
    mat.hl.spec,
    T.mix(...TUNING.shine, S)
      .mul(gloss)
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
    const h = (q) => T.texture(relief, q).r.mul(TUNING.relief).mul(pores).mul(calm);
    const fine = raised(T, n, xy, h);
    return T.normalize(T.mix(made, fine, here));
  })();
  mat.needsUpdate = true;
  return (look = {}) => {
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
}
