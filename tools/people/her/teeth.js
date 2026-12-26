/**
 * Her teeth and the inside of her mouth. Human Lab tells the upper lip from the lower one by height, halfway between
 * the highest and the lowest point of the opening. Her lips meet in a curve, so near the corners the lower lip lies
 * higher than that, and the inside of the mouth folded over itself there. Which lip a point belongs to never changes,
 * so it is looked up once here. Nothing in Human Lab's own files changes.
 */
const TUNING = {
  /** How far the lining stands behind the lips, up and down (cm), before it narrows to the throat. */
  room: { up: 1.35, down: 1.7 },
  /** How the lining runs back: depth (cm), how it widens, and how it narrows again. */
  ...{ depth: 8, step: 0.25, wide: 0.75, narrow: 0.6 },
  /** Around the corners the lining opens gently, over this many points of the rim. */
  corner: 9,
  /** The front teeth are laid in a flatter curve up to here, as a distance from the middle squared (cm²). */
  front: 4,
};

/** The first `low` points of the rim, from corner to corner, are the lower lip. */
export function sides(n, low) {
  const s = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const lower = i < low;
    const from = lower ? i : i - low;
    const near = Math.min(from, (lower ? low : n - low) - from);
    s[i] = (lower ? -1 : 1) * Math.sin(Math.min(1, near / TUNING.corner) * (Math.PI / 2));
  }
  return s;
}

/** look: { up, out } moves the upper teeth (cm); { low } the lower ones; wide stretches both rows, flat takes that much of the bend out of them (1/cm); light is what is left of the light on them, lining on the skin behind them. */
export function teeth(human, { T }, look) {
  const { mouth, head } = human;
  const fit = mouth.fit.bind(mouth);
  mouth.fit = () => {
    fit();
    mouth.uo[1] += look.up;
    mouth.uo[2] += look.out;
    mouth.lw[1] += look.low;
    mouth.lw[2] += look.out;
    mouth.sx *= look.wide;
  };
  mouth.fit();
  for (const { geometry } of [...mouth.up, ...mouth.lo]) {
    const { position } = geometry.attributes;
    for (let i = 0; i < position.count; i++)
      position.setZ(
        i,
        position.getZ(i) + look.flat * Math.min(position.getX(i) ** 2, TUNING.front),
      );
  }
  const { material: enamel } = mouth.up[0];
  enamel.colorNode = T.vec4(enamel.colorNode.rgb.mul(T.vec3(...look.light)), 1);
  enamel.clearcoatNode = enamel.clearcoatNode.mul(look.light[0]);

  const { material: skin } = mouth.lining;
  skin.colorNode = T.vec4(skin.colorNode.rgb.mul(look.lining), 1);
  // Deep in the shade nothing glitters.
  Object.assign(skin, { roughness: 1, specularIntensity: 0, clearcoat: 0 });

  const { rim, K, lp } = mouth;
  const n = rim.length;
  const x = (i) => head.base[rim[i] * 3];
  // The corners: the points furthest to either side.
  const all = [...rim.keys()];
  const one = all.reduce((a, i) => (x(i) > x(a) ? i : a), 0);
  const two = all.reduce((a, i) => (x(i) < x(a) ? i : a), 0);
  const side = sides(n, Math.abs(one - two));
  const update = mouth.update.bind(mouth);
  mouth.update = (...v) => {
    update(...v);
    const { room, depth, step, wide, narrow } = TUNING;
    for (let k = 0; k < K; k++) {
      const f = k / (K - 1);
      const w = f * f;
      const g = Math.sin(Math.min(1, f * 1.6) * (Math.PI / 2));
      for (let i = 0; i < n; i++) {
        const a = rim[i] * 3;
        const b = (k * n + i) * 3;
        const s = side[i];
        lp[b] = head.cur[a] * (1 + wide * g - narrow * w);
        lp[b + 1] = head.cur[a + 1] + s * (s < 0 ? room.down : room.up) * g * (1 - 0.4 * w);
        lp[b + 2] = head.cur[a + 2] - depth * f - step * g;
      }
    }
    mouth.la.needsUpdate = true;
  };
}
