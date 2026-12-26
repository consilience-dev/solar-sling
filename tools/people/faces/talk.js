import { EXPR, expand } from './js/face.js';

/**
 * Speech. A line is a recording with the start and end of every sound in it. Each sound has a mouth shape, and says how
 * much it insists on its jaw, lips, rounding and tongue. Neighbours that do not care give way, so "s" before "oo" is
 * already round. The lips close fully on m, b and p, and the lower lip meets the teeth on f and v, whatever is next.
 */
const TUNING = {
  /** The mouth gets there before the sound does (s). */
  lead: 0.035,
  /** How far each part's pull reaches past its sound (s). */
  reach: { jaw: 0.055, lips: 0.045, round: 0.085, tongue: 0.035 },
  smooth: 0.022,
  /** Closing for m, b, p, f and v: how long before and after (s). */
  shut: 0.065,
  /** Quiet vowels open this much, loud ones that much. */
  loud: [0.62, 1.2],
  /** Into the next look (s). */
  look: 0.22,
  nod: 0.17,
  /** The trail of a tear dries in about this long (s). A drop stops and runs on: how often, how much. */
  dries: 7,
  creeps: [2.3, 0.064],
  /** On a loud sound the brows, eyes and nose jump too: how loud it must be (share of the loudest), and how long (s). */
  stress: { from: 0.45, early: 0.05, wide: 0.13 },
  idle: { twist: 0.018, lean: 0.014, bend: 0.012 },
};
const PART = {
  jaw: ['jawDrop'],
  lips: ['lowerLipDepressor', 'upperLipRaiser', 'lipStretcher', 'lipCornerPuller'],
  round: ['lipPucker', 'lipFunneler'],
  tongue: ['up', 'out', 'back'],
};
const s = (jaw, lips, round, tongue, pull) => ({ jaw: [jaw], lips, round, tongue, pull });
const none = [0, 0];
/** jaw; lower lip down, upper lip up, wide, corners; pucker, funnel; tongue tip up, out, back up; pull of each part. */
export const SOUNDS = {
  AA: s(0.44, [0.2, 0.12, 0, 0], none, [0, 0, 0], [1, 1, 1, 0.5]),
  AE: s(0.38, [0.28, 0.18, 0.16, 0.08], none, [0, 0, 0.2], [1, 1, 1, 0.5]),
  AH: s(0.28, [0.2, 0.1, 0, 0], none, [0, 0, 0.2], [0.8, 0.8, 0.7, 0.5]),
  AO: s(0.36, [0.12, 0.05, 0, 0], [0.18, 0.3], [0, 0, 0.1], [1, 1, 1.5, 0.5]),
  AW: s(0.4, [0.2, 0.1, 0, 0], [0.12, 0.1], [0, 0, 0], [1, 1, 1, 0.5]),
  AY: s(0.4, [0.24, 0.13, 0.06, 0.05], none, [0, 0, 0.1], [1, 1, 1, 0.5]),
  EH: s(0.28, [0.28, 0.16, 0.12, 0.05], none, [0, 0, 0.4], [1, 1, 1, 0.5]),
  ER: s(0.16, [0.2, 0.08, 0, 0], [0.22, 0.22], [0.2, 0, 0.6], [1, 0.8, 1.5, 0.8]),
  EY: s(0.22, [0.34, 0.18, 0.2, 0.12], none, [0, 0, 0.7], [1, 1, 1, 0.5]),
  IH: s(0.18, [0.3, 0.16, 0.12, 0.08], none, [0, 0, 0.6], [0.8, 0.9, 0.8, 0.5]),
  IY: s(0.1, [0.38, 0.2, 0.26, 0.18], none, [0, 0, 0.9], [1, 1.2, 1, 0.6]),
  OW: s(0.24, [0.06, 0, 0, 0], [0.42, 0.2], [0, 0, 0.3], [1, 1, 2, 0.5]),
  OY: s(0.28, [0.1, 0.05, 0, 0], [0.32, 0.22], [0, 0, 0.3], [1, 1, 2, 0.5]),
  UH: s(0.16, [0.15, 0.05, 0, 0], [0.22, 0.2], [0, 0, 0.5], [0.8, 0.8, 1.2, 0.5]),
  UW: s(0.17, [0.08, 0, 0, 0], [0.6, 0.18], [0, 0, 0.6], [1, 1, 2.5, 0.5]),
  M: s(0.04, [0, 0, 0, 0], none, [0, 0, 0.2], [0.8, 2, 0.15, 0.1]),
  F: s(0.07, [0, 0.36, 0, 0], none, [0, 0, 0], [1.2, 2, 0.5, 0.1]),
  W: s(0.09, [0, 0, 0, 0], [0.72, 0.12], [0, 0, 0.5], [1, 1.2, 3, 0.3]),
  S: s(0.035, [0.36, 0.18, 0.12, 0.05], none, [0.35, 0, 0.4], [2, 0.9, 0.25, 2]),
  SH: s(0.05, [0.24, 0.12, 0, 0], [0.2, 0.52], [0.3, 0, 0.6], [2, 1, 2.2, 1.5]),
  TH: s(0.13, [0.24, 0.14, 0, 0], none, [0.62, 1, 0], [1.2, 0.8, 0.3, 4]),
  T: s(0.09, [0.24, 0.12, 0.05, 0], none, [0.8, 0.1, 0.2], [0.7, 0.35, 0.1, 3]),
  L: s(0.17, [0.24, 0.14, 0.04, 0], none, [1, 0.25, 0], [0.7, 0.4, 0.15, 4]),
  R: s(0.11, [0.16, 0.06, 0, 0], [0.28, 0.24], [0.3, 0, 0.6], [0.7, 0.6, 1.5, 1.5]),
  K: s(0.13, [0.2, 0.1, 0.04, 0], none, [0, 0, 1], [0.4, 0.3, 0.1, 2]),
  HH: s(0.2, [0.2, 0.1, 0, 0], none, [0, 0, 0.2], [0.2, 0.2, 0.1, 0.2]),
  Y: s(0.08, [0.3, 0.16, 0.2, 0.12], none, [0, 0, 0.9], [0.7, 0.7, 0.8, 1]),
  SIL: s(0, [0, 0, 0, 0], none, [0, 0, 0.1], [0.8, 0.8, 0.6, 0.4]),
};
const SAME = { B: 'M', P: 'M', V: 'F', Z: 'S', ZH: 'SH', CH: 'SH', JH: 'SH', DH: 'TH' };
Object.assign(SAME, { D: 'T', N: 'T', G: 'K', NG: 'K' });
export const shapeOf = (name) => SAME[name] ?? name;
const VOWEL = /^[AEIOU]/;
const LIPS = PART.lips;
const OPEN = EXPR.flatMap((n, i) =>
  /^(jawDrop|upperLipRaiser|lowerLipDepressor)/.test(n) ? [i] : [],
);
/** How far a drop has come after the share `k` of its time: every tear stops at other places. */
const creep = (k, seed) => {
  const [often, much] = TUNING.creeps;
  const turn = (q) => q + much * Math.sin(2 * Math.PI * often * q + seed * 2.7);
  return (turn(k) - turn(0)) / (turn(1) - turn(0));
};
const smooth = (x) => {
  const q = Math.min(1, Math.max(0, x));
  return q * q * (3 - 2 * q);
};

export class Line {
  /** `data` is what tools/people/voice/line.py writes, `beats` how he acts it. */
  constructor(data, { beats = [], stress = {}, tears = [] } = {}) {
    Object.assign(this, data);
    this.stress = expand(stress);
    this.tears = tears.map((q) => ({ ...q, at: q.at ?? this.word(q.on) + (q.after ?? 0) }));
    const [quiet, loud] = TUNING.loud;
    const top = Math.max(...this.sounds.map((q) => q[3]));
    const { from: least, early } = TUNING.stress;
    this.hits = this.sounds
      .filter(([name, , , level]) => VOWEL.test(name) && level / top > least)
      .map(([, from, to, level]) => ({
        at: (from + to) / 2 - early,
        k: (level / top - least) / (1 - least),
      }));
    this.list = this.sounds.map(([name, from, to, level]) => {
      const shape = SOUNDS[shapeOf(name)];
      const k = VOWEL.test(name) ? quiet + (loud - quiet) * Math.min(1, level / top / 0.8) : 1;
      return { name: shapeOf(name), from: from - TUNING.lead, to: to - TUNING.lead, shape, k };
    });
    let n = -1;
    this.beats = beats.map((b) => {
      n = b.on ? this.words.findIndex((w, i) => i >= n && w[0] === b.on) : n;
      if (b.on && n < 0) throw new Error(`no word "${b.on}" in the line`);
      const at = b.at ?? (b.on ? this.words[n][1] : 0) + (b.after ?? 0);
      return { ...b, at, face: expand(b.face ?? {}) };
    });
  }
  word(name) {
    const w = this.words.find((q) => q[0] === name);
    if (!w) throw new Error(`no word "${name}" in the line`);
    return w[1];
  }
  /**
   * Water in his eyes, and for his right and left cheek: where the drop is (0 on the lid, 1 at the chin), how wet its
   * trail is, and the same two for the trail of the tear before.
   */
  crying(t) {
    const out = { well: 0, right: [0, 0, 0, 0], left: [0, 0, 0, 0] };
    for (const q of this.tears) {
      const k = Math.min(1, Math.max(0, (t - q.at) / q.takes));
      if (q.what === 'well') out.well = Math.max(out.well, k * (q.to ?? 1));
      else if (k > 0) {
        const [run, wet] = out[q.what];
        const dry = Math.exp(-Math.max(0, t - q.at - q.takes) / TUNING.dries);
        out[q.what] = [creep(k, q.at) * (q.to ?? 1), dry, run, wet];
      }
    }
    return out;
  }
  /** Where every part of the mouth wants to be. */
  wish(t) {
    const out = {};
    Object.entries(PART).forEach(([part, names], p) => {
      const sum = names.map(() => 0);
      let all = 1e-9;
      for (const q of this.list) {
        const far = Math.max(0, q.from - t, t - q.to) / TUNING.reach[part];
        if (far > 9) continue;
        const w = q.shape.pull[p] * Math.exp(-far);
        all += w;
        const k = part === 'jaw' || part === 'lips' ? q.k : 1;
        for (let i = 0; i < sum.length; i++) sum[i] += q.shape[part][i] * k * w;
      }
      for (let i = 0; i < sum.length; i++) out[names[i]] = sum[i] / all;
    });
    return out;
  }
  /** How shut the lips are for m, b and p, and how far the lower lip is under the teeth for f and v. */
  shut(t, name) {
    let most = 0;
    for (const q of this.list)
      if (q.name === name) {
        const far = Math.max(0, q.from + 0.015 - t, t - q.to + 0.01);
        most = Math.max(most, smooth(1 - far / TUNING.shut));
      }
    return most;
  }
  /** Everything at a moment: `face` is added to his mood, the head is in radians, the eyes from -1 to 1. */
  pose(t) {
    const taps = [-1, -0.5, 0, 0.5, 1].map((q) => this.wish(t + q * TUNING.smooth));
    const part = Object.fromEntries(
      Object.keys(taps[0]).map((k) => [k, taps.reduce((a, q) => a + q[k], 0) / taps.length]),
    );
    const { up, out, back, ...m } = part;
    const [lips, bite] = [this.shut(t, 'M'), this.shut(t, 'F')];
    m.jawDrop *= 1 - 0.85 * lips;
    m.jawDrop += (0.07 - m.jawDrop) * bite * 0.8;
    for (const k of LIPS) m[k] *= 1 - lips * (k === 'lipCornerPuller' ? 0.3 : 1);
    m.lipFunneler *= 1 - lips;
    m.lowerLipDepressor *= 1 - bite;
    m.lipPressor = 0.14 * lips;
    m.lipsToward = 0.2 * lips;
    const face = expand(m);
    for (const k of ['lipSuck_LB', 'lipSuck_RB']) face[EXPR.indexOf(k)] = 0.45 * bite;

    const head = { twist: 0, lean: 0, bend: 0 };
    const eyes = [0, 0];
    let blink = false;
    this.beats.forEach((b, i) => {
      const next = this.beats[i + 1];
      const into = b.ease ?? TUNING.look;
      const w =
        (i ? smooth((t - b.at) / into + 0.5) : 1) *
        (next ? 1 - smooth((t - next.at) / (next.ease ?? TUNING.look) + 0.5) : 1);
      for (let k = 0; k < face.length; k++) face[k] += b.face[k] * w;
      for (const k in head) head[k] += (b.head?.[k] ?? 0) * w;
      eyes[0] += (b.eyes?.[0] ?? 0) * w;
      eyes[1] += (b.eyes?.[1] ?? 0) * w;
      if (b.nod) head.bend += b.nod * Math.exp(-(((t - b.at - 0.1) / TUNING.nod) ** 2));
      if (b.blink && t >= b.at && t < b.at + 0.05) blink = true;
    });
    let hit = 0;
    for (const h of this.hits)
      hit = Math.max(hit, h.k * Math.exp(-(((t - h.at) / TUNING.stress.wide) ** 2)));
    for (let k = 0; k < face.length; k++) face[k] += this.stress[k] * hit;
    // Whatever he acts, m, b and p still close the lips.
    for (const k of OPEN) face[k] *= 1 - lips;
    const { idle } = TUNING;
    head.twist += idle.twist * (Math.sin(t * 1.3) + 0.6 * Math.sin(t * 2.9 + 1));
    head.lean += idle.lean * (Math.sin(t * 0.9 + 2) + 0.6 * Math.sin(t * 2.3));
    head.bend += idle.bend * (Math.sin(t * 1.7 + 1) + 0.6 * Math.sin(t * 3.7 + 2));
    return {
      face,
      tongue: { up, out, back },
      head,
      tears: this.crying(t),
      eyes,
      blink,
      lips,
      bite,
    };
  }
}
