/**
 * Eyebrows, hair by hair. Human Lab's follow one thin arch that ends in a point. These are fuller and straighter: the
 * first hairs stand up, the middle ones lie outwards, upper and lower ones lean towards each other, and the tail thins.
 */
const TUNING = {
  seed: 23,
  hairs: 2100,
  steps: 4,
  /** The middle line, from the nose outwards: [x, y, half its height], in cm on the resting face. */
  line: [
    [1.25, 163.95, 0.32],
    [2, 164.15, 0.46],
    [3, 164.42, 0.45],
    [4.1, 164.68, 0.36],
    [5, 164.62, 0.24],
    [5.9, 164.25, 0.1],
  ],
  /** The highest arch (cm). */
  arch: 0.24,
  /** Brow hairs are too short and mixed to shine like combed hair. */
  shine: 0.5,
  width: [0.008, 0.007],
  length: [0.5, 0.35],
};
const ramp = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;

/** Where a point of the resting face is in the brow: along it from 0 to 1, across it from -1 to 1, and how thick it is there. */
export function inBrow(x, y, { thick = 1, arch = 0 } = {}) {
  const { line } = TUNING;
  const a = Math.abs(x);
  const lift = arch * TUNING.arch * Math.exp(-(((a - 4.3) / 1.2) ** 2));
  let i = 0;
  while (i < line.length - 2 && a > line[i + 1][0]) i++;
  const [p, q] = [line[i], line[i + 1]];
  const f = (a - p[0]) / (q[0] - p[0]);
  const c = Math.min(1, Math.max(0, f));
  const along = (a - line[0][0]) / (line.at(-1)[0] - line[0][0]);
  const across = (y - lift - mix(p[1], q[1], f)) / (thick * mix(p[2], q[2], c));
  const full =
    ramp(-0.05, 0.16, along) * ramp(1.03, 0.72, along) * ramp(1.15, 0.45, Math.abs(across));
  return { along, across, full };
}

/** Puts the new brows on `human.faceHair` in place of its own. Returns set({ thick, dense, arch }) to grow them again. */
export function brows(human, { T }, { Ribbons, Roots, V, rng }) {
  const { faceHair, head, stage, bones, hu } = human;
  const { d } = head;
  const n = d.pos.length / 3;
  const hr = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++)
    if (d.pos[i * 3 + 2] > 3) hr[i * 4] = Math.abs(d.pos[i * 3 + 1] - 164.4) < 1.4 ? 255 : 0;
  const roots = new Roots({ ...d, hr }, 0);
  const rb = new Ribbons(stage, bones, hu, TUNING.hairs, TUNING.steps, {
    ...{ dynamic: true, minPx: 0.32, shadow: false, taper: 0.85, alpha: 0.9 },
  });
  const grow = (look = {}) => {
    const R = rng(TUNING.seed);
    const list = [];
    const count = TUNING.hairs * (look.dense ?? 1) * Math.min(1, look.thick ?? 1);
    for (let tries = 0; list.length < count && tries < TUNING.hairs * 60; tries++) {
      const r = roots.pick(R);
      const p = roots.at(r, d.pos);
      const { along: t, across: u, full } = inBrow(p[0], p[1], look);
      if (R() > full) continue;
      const s = Math.sign(p[0]);
      // Up at the nose, outwards along the middle, a little down at the tail. Each edge leans to the middle.
      const up =
        mix(1, 0.32, ramp(0, 0.28, t)) - 0.5 * ramp(0.5, 1, t) - 0.42 * u * ramp(0.08, 0.35, t);
      const out = mix(0.3, 1, ramp(0, 0.25, t));
      list.push({
        r,
        d: V.norm([s * out, up + (R() - 0.5) * 0.35, -0.42 * t]),
        L:
          (TUNING.length[0] + TUNING.length[1] * R()) *
          mix(1, 0.5, ramp(0.5, 1, t)) *
          mix(0.75, 1, ramp(0, 0.15, t)),
        w: TUNING.width[0] + TUNING.width[1] * R(),
        // The head curves away under the tail.
        h: 0.025 + 0.045 * R() + 0.05 * ramp(0.5, 0.9, t),
        z: R(),
      });
    }
    rb.geo.setDrawRange(0, list.length * TUNING.steps * 6);
    Object.assign(faceHair, { list, first: true });
  };
  rb.mesh.material.hl.rough = T.float(TUNING.shine);
  human.group.remove(faceHair.br.mesh);
  human.group.add(rb.mesh);
  Object.assign(faceHair, { br: rb, roots });
  grow();
  return grow;
}
