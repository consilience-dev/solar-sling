import { KINDS, UNDERTONES } from './skin.js';

/**
 * Random people, very different from one another. A person is a flat list of numbers and names, so that it can be saved,
 * copied as text and made again exactly.
 */
const TUNING = {
  /** Shapes of the face are drawn round the average one: how far they spread, and where they stop (standard deviations). */
  spread: 1.45,
  most: 2.5,
  /** How many are shaved, grey, and have clear skin. */
  shaved: 0.25,
  grey: 0.2,
  clear: 0.4,
  /** A swap of one part must be seen: a new number is at least this far from the old one (share of the range). */
  apart: 0.12,
};
const EYES = {
  'dark brown': ['#4a2a14', '#6b3f1c'],
  'very dark brown': ['#2c1a0d', '#3d2411'],
  brown: ['#6b4a26', '#7a5229'],
  hazel: ['#5d5a34', '#7a5a2c'],
  green: ['#5d7355', '#80663a'],
  blue: ['#5f7f93', '#8a7a55'],
  grey: ['#6c7276', '#7c7360'],
};
const HAIR = {
  black: '#0e0a08',
  'near black': '#1c1614',
  'dark brown': '#33261e',
  brown: '#5b4230',
  red: '#5e2c17',
  blond: '#8d6f45',
};
const STYLES = ['swept', 'swept', 'crop', 'crop', 'buzz', 'curly', 'bald', 'long', 'bun'];
const shape = (is = 0) => ({ shape: true, min: -TUNING.most, max: TUNING.most, is });
const from = (min, max, is, more) => ({ min, max, is, ...more });
const one = (of, is) => ({ of, is });

/** What New skin changes. How dark he is stays. */
export const SKIN = ['skin', 'beard'];

/** Each part of the face: its name on the page, and what it is made of. `is` is the man in his early thirties. */
export const PARTS = {
  colour: [
    'Skin colour',
    {
      tone: from(0.5, 5.2, 2.8, { ratio: true }),
      sun: from(0, 1, 0.3),
    },
  ],
  skin: [
    'Skin detail',
    {
      kind: one(KINDS, 'fine'),
      undertone: one(UNDERTONES, 'neutral'),
      pores: from(0.2, 2.4, 1),
      grain: from(0.6, 1.7, 1),
      lumps: from(0.2, 3, 1),
      patches: from(0.1, 2, 1),
      redness: from(0.4, 1.8, 0.9),
      shine: from(0.2, 2, 1),
      dull: from(0, 2, 1),
      soft: from(0.5, 2.6, 1),
      freckles: from(0, 1.2, 0.1, { none: TUNING.clear }),
    },
  ],
  beard: ['Beard shadow', { beard: from(0.2, 1.7, 1.15, { none: TUNING.shaved }) }],
  head: [
    'Face shape',
    {
      weight: shape(),
      faceLength: shape(0.2),
      faceWidth: shape(-0.3),
      jawWidth: shape(0.5),
      chinWidth: shape(),
      chinOut: shape(0.9),
      foreheadHeight: shape(),
      uneven: from(0.4, 2, 1),
    },
  ],
  eyes: [
    'Eyes',
    {
      eyeSpacing: shape(),
      eyeWidth: shape(0.7),
      eyeHeight: shape(0.4),
      eyeTilt: shape(),
      eyeColour: one(Object.keys(EYES), 'dark brown'),
      iris: from(0.34, 0.42, 0.385),
      pupil: from(0.2, 0.55, 0.33),
      ring: from(0.1, 1, 0.7),
      eyesOut: from(0, 0.12, 0.075),
      lids: from(0, 0.24, 0.1),
      bloodshot: from(0, 0.8, 0.2),
      lashes: from(0.5, 1.5, 1),
    },
  ],
  brows: [
    'Eyebrows',
    {
      browHeight: shape(-0.35),
      browRidge: shape(0.7),
      browThick: from(0.5, 1.4, 1),
      browDense: from(0.35, 1, 1),
      browArch: from(-0.5, 1, 0),
      browHairs: from(0.6, 1.6, 1.3),
    },
  ],
  nose: [
    'Nose',
    {
      noseWidth: shape(-0.2),
      noseLength: shape(0.2),
      noseOut: shape(),
      noseBridge: shape(0.6),
    },
  ],
  mouth: [
    'Mouth',
    {
      mouthWidth: shape(),
      lipFullness: shape(0.1),
      lipOut: shape(),
      lipColour: from(0.1, 0.8, 0.3),
    },
  ],
  ears: ['Ears', { earSize: shape(), earOut: shape(), earForward: from(-0.4, 1.8, 1) }],
  hair: [
    'Hair',
    {
      style: one(STYLES, 'swept'),
      hairColour: one(Object.keys(HAIR), 'black'),
      grey: from(0, 0.8, 0, { none: 1 - TUNING.grey }),
      length: from(0.6, 1.5, 1),
      volume: from(0.5, 1.6, 1),
      curl: from(0, 1.1, 0),
      seed: from(1, 9999, 11),
    },
  ],
  age: [
    'Age and tiredness',
    { age: from(0, 1, 0.1, { often: 'low' }), tired: from(0, 1.1, 0.35, { often: 'low' }) },
  ],
};
const SPEC = Object.assign({}, ...Object.values(PARTS).map(([, s]) => s));
export const AVERAGE = Object.fromEntries(Object.entries(SPEC).map(([k, s]) => [k, s.is]));

const tidy = (v) => Math.round(v * 1000) / 1000;
function draw(s, old) {
  const R = Math.random;
  if (s.of) {
    const rest = s.of.filter((v) => v !== old);
    return rest[Math.floor(R() * rest.length)];
  }
  if (R() < (s.none ?? 0)) return 0;
  let v = 0;
  for (let i = 0; i < 20; i++) {
    if (s.shape) {
      const normal = Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
      v = Math.max(s.min, Math.min(s.max, normal * TUNING.spread));
    } else if (s.ratio) v = s.min * (s.max / s.min) ** R();
    else v = s.min + (s.max - s.min) * R() ** (s.often ? 2.2 : 1);
    if (Math.abs(v - old) > TUNING.apart * (s.max - s.min)) break;
  }
  return tidy(v);
}

/** The person with some parts drawn again. */
export function roll(person, parts) {
  const next = { ...AVERAGE, ...person };
  for (const id of parts)
    for (const [k, s] of Object.entries(PARTS[id][1])) next[k] = draw(s, next[k]);
  return next;
}

/** A person from text: only known names, only numbers in range. */
export function person(o) {
  if (!o || typeof o !== 'object') return null;
  const out = { ...AVERAGE };
  for (const [k, s] of Object.entries(SPEC)) {
    if (!(k in o)) continue;
    if (s.of) out[k] = s.of.includes(o[k]) ? o[k] : s.is;
    else if (Number.isFinite(Number(o[k])))
      out[k] = Math.min(s.max, Math.max(s.none ? 0 : s.min, Number(o[k])));
  }
  return out;
}

/** The same text for two people who differ only in their skin. */
export function bonesOf(p) {
  const skin = ['colour', ...SKIN].flatMap((id) => Object.keys(PARTS[id][1]));
  return JSON.stringify(Object.entries(p).filter(([k]) => !skin.includes(k)));
}

/** The same shape as the entries of MEN. */
export function manOf(p) {
  const build = Object.fromEntries(
    Object.entries(SPEC)
      .filter(([, s]) => s.shape)
      .map(([k]) => [k, p[k]]),
  );
  const [color, inner] = EYES[p.eyeColour];
  return {
    id: 'made',
    build,
    asym: p.uneven,
    age: {
      lines: [0.9 * p.age, p.age, p.age, 1.05 * p.age],
      sculpt: 0.2 + 1.2 * p.age,
      dark: p.tired,
      ears: p.earForward,
    },
    surface: {
      colour: p.patches,
      stubble: p.beard,
      ...{ kind: p.kind, under: p.undertone, pores: p.pores, grain: p.grain },
      ...{ lumps: p.lumps, dull: p.dull },
      shine: p.shine,
      soft: p.soft,
      brows: p.browThick,
    },
    eyes: { out: p.eyesOut, lids: p.lids, size: p.iris },
    brows: { thick: p.browThick, dense: p.browDense, arch: p.browArch },
    recipe: {
      skin: {
        ...{ tone: p.tone, redness: p.redness, sun: p.sun, freckles: p.freckles },
        ...{ lips: p.lipColour, oil: 1, relief: 1 + 1.6 * p.age },
      },
      hair: {
        ...{ style: p.style, color: HAIR[p.hairColour], grey: p.grey, length: p.length },
        ...{ volume: p.volume, curl: p.curl, seed: Math.round(p.seed) },
        ...{ brows: p.browHairs, lashes: p.lashes },
      },
      eyes: { color, inner, pupil: p.pupil, ring: p.ring, red: p.bloodshot },
    },
  };
}

const WORDS =
  'Amber Aspen Birch Bramble Brook Canyon Cedar Cinder Clover Comet Copper Coral Delta Ember Falcon Fern Flint Glacier Harbor Hazel Heron Indigo Juniper Kestrel Lagoon Maple Marble Meadow Mesa Nimbus Oak Onyx Opal Otter Pebble Pine Quartz Raven Ridge River Saffron Sage Slate Sparrow Summit Thistle Tundra Willow Zephyr'.split(
    ' ',
  );
/** A short name nobody has yet. */
export function nameOf(taken) {
  for (;;) {
    const word = WORDS[Math.floor(Math.random() * WORDS.length)];
    const name = `${word} ${1 + Math.floor(Math.random() * 99)}`;
    if (!taken.includes(name)) return name;
  }
}

/**
 * Saved faces. They are kept in this browser and, where the page has a database, there as well, so that they are also on
 * the owner's other devices and can be read by whoever works on the faces.
 */
export class Shelf {
  constructor(key, changed) {
    this.key = key;
    this.changed = changed;
    this.list = [];
    this.db = null;
    try {
      const kept = JSON.parse(localStorage.getItem(key));
      if (Array.isArray(kept)) this.list = kept.filter((f) => f?.id && person(f.person));
    } catch {}
    this.connect().catch((e) => console.warn('Faces stay in this browser.', e));
  }
  async connect() {
    this.db = (await window.claude?.use?.('db')) ?? null;
    if (!this.db) return;
    this.db.collection('faces').onSnapshot(
      (snap) => {
        if (snap.metadata?.fromCache) return;
        const there = snap.docs.map((d) => ({ ...d.data(), id: d.id, there: true }));
        const ids = new Set(there.map((f) => f.id));
        // What was saved before the database answered is still only here.
        const here = this.list.filter((f) => !f.there && !ids.has(f.id));
        this.list = [...here, ...there].sort((a, b) => b.at - a.at);
        this.keep();
        for (const f of here) this.send(f);
      },
      (e) => console.warn('Faces stay in this browser.', e),
    );
  }
  async send({ id, name, at, person: p, pic }) {
    try {
      await this.db.doc(`faces/${id}`).set({ name, at, person: p, pic });
    } catch (e) {
      console.warn('This face stays in this browser.', e);
    }
  }
  keep() {
    try {
      localStorage.setItem(this.key, JSON.stringify(this.list));
    } catch {}
    this.changed();
  }
  add(name, p, pic) {
    const at = Date.now();
    const f = { id: `f${at}`, name, at, person: { ...p }, pic };
    this.list.unshift(f);
    this.keep();
    if (this.db) this.send(f);
  }
  drop(id) {
    this.list = this.list.filter((f) => f.id !== id);
    this.keep();
    this.db?.doc(`faces/${id}`).delete().catch(console.warn);
  }
}
