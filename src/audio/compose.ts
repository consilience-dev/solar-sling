/**
 * The composer: pure functions from (seed, mode, mood, bar number) to notes.
 * No audio nodes here, so the music can be tested in Node and is identical for a given seed.
 */
import type { RegionId } from '@/contracts/galaxy';
import type { GameMode } from '@/contracts/view';
import { clamp, smoothstep } from '@/core/dmath';
import { derive, makeRng } from '@/core/prng';

export type MusicMode = Exclude<GameMode, 'boot'>;
export type LayerId = 'pad' | 'bass' | 'arp' | 'lead' | 'perc';
export const LAYER_IDS: readonly LayerId[] = ['pad', 'bass', 'arp', 'lead', 'perc'];
export type Drum = 'kick' | 'snare' | 'shaker' | 'tick' | 'tom';

export const BEATS_PER_BAR = 4;
const STEPS_PER_BAR = 16;
const SECTION_BARS = 8;

/** A region's harmony. Chord roots are scale degrees from 0. */
export interface Mood {
  root: number;
  scale: readonly number[];
  progressions: { calm: number[]; drive: number[]; grand: number[] };
  /** Pad filter cutoff, Hz. */
  brightness: number;
  /** 0..1: how busy the arpeggio is. */
  density: number;
  /** Low toms under the beat. */
  ominous: boolean;
  /** Diner-band bass and off-beat chords. */
  oompah: boolean;
}

const LYDIAN = [0, 2, 4, 6, 7, 9, 11];
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MIXOLYDIAN = [0, 2, 4, 5, 7, 9, 10];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const MINOR = [0, 2, 3, 5, 7, 8, 10];
const PHRYGIAN = [0, 1, 3, 5, 7, 8, 10];
const HARMONIC_MINOR = [0, 2, 3, 5, 7, 8, 11];

/** Progressions avoid each scale's diminished triads (checked by a test). */
export const MOODS: Record<RegionId, Mood> = {
  localArm: {
    root: 50,
    scale: LYDIAN,
    progressions: { calm: [0, 1, 0, 4], drive: [0, 4, 5, 1], grand: [0, 1, 4, 5] },
    brightness: 2400,
    density: 0.35,
    ominous: false,
    oompah: false,
  },
  sagittariusArm: {
    root: 55,
    scale: MAJOR,
    progressions: { calm: [0, 3, 5, 3], drive: [0, 4, 5, 3], grand: [3, 4, 5, 0] },
    brightness: 2200,
    density: 0.45,
    ominous: false,
    oompah: false,
  },
  scutumArm: {
    root: 57,
    scale: MIXOLYDIAN,
    progressions: { calm: [0, 6, 0, 3], drive: [0, 6, 3, 0], grand: [0, 3, 6, 4] },
    brightness: 2000,
    density: 0.5,
    ominous: false,
    oompah: false,
  },
  normaArm: {
    root: 52,
    scale: DORIAN,
    progressions: { calm: [0, 3, 0, 6], drive: [0, 3, 2, 6], grand: [0, 2, 3, 4] },
    brightness: 1750,
    density: 0.55,
    ominous: false,
    oompah: false,
  },
  bulge: {
    root: 49,
    scale: MINOR,
    progressions: { calm: [0, 5, 2, 6], drive: [0, 5, 3, 4], grand: [5, 6, 0, 2] },
    brightness: 1600,
    density: 0.6,
    ominous: false,
    oompah: false,
  },
  cmz: {
    root: 48,
    scale: PHRYGIAN,
    progressions: { calm: [0, 1, 0, 6], drive: [0, 1, 6, 0], grand: [0, 5, 1, 0] },
    brightness: 1300,
    density: 0.75,
    ominous: true,
    oompah: false,
  },
  nuclearCluster: {
    root: 46,
    scale: HARMONIC_MINOR,
    progressions: { calm: [0, 3, 5, 4], drive: [0, 5, 3, 4], grand: [5, 3, 4, 0] },
    brightness: 1200,
    density: 0.9,
    ominous: true,
    oompah: false,
  },
  sgrA: {
    root: 53,
    scale: MAJOR,
    progressions: { calm: [0, 5, 3, 4], drive: [0, 0, 3, 4], grand: [0, 5, 1, 4] },
    brightness: 2600,
    density: 0.7,
    ominous: false,
    oompah: true,
  },
};

interface Arrangement {
  bpm: number;
  progression: keyof Mood['progressions'];
  /** Bars per chord. */
  chordBars: number;
  /** Intensity with nothing going on, and how much speed and danger add. */
  floor: number;
  react: number;
  bass: ReadonlyArray<readonly [step: number, steps: number, tone: 0 | 1 | 2]>;
  drums: Partial<Record<Drum, readonly number[]>>;
  /** Bars of the eight-bar section where the lead sings a two-bar phrase. */
  leadBars: readonly number[];
  /** Opens with the game's own tune instead of an improvised one. */
  theme: boolean;
  /** Overall trim, set from the offline loudness report. */
  trim: number;
}

/** Bass tones: 0 root, 1 fifth, 2 octave. */
export const ARRANGEMENTS: Record<MusicMode, Arrangement> = {
  title: {
    bpm: 76,
    progression: 'calm',
    chordBars: 1,
    floor: 0.55,
    react: 0,
    bass: [
      [0, 10, 0],
      [10, 5, 1],
    ],
    drums: { shaker: [4, 12], tick: [10] },
    leadBars: [0, 2, 4, 6],
    theme: true,
    trim: 0.8,
  },
  map: {
    bpm: 68,
    progression: 'calm',
    chordBars: 2,
    floor: 0.4,
    react: 0,
    bass: [[0, 14, 0]],
    drums: {},
    leadBars: [4],
    theme: false,
    trim: 0.9,
  },
  cruise: {
    bpm: 112,
    progression: 'drive',
    chordBars: 2,
    floor: 0.42,
    react: 1,
    bass: [
      [0, 3, 0],
      [4, 2, 0],
      [6, 2, 2],
      [8, 3, 0],
      [12, 2, 1],
      [14, 2, 2],
    ],
    drums: { kick: [0, 8], shaker: [2, 6, 10, 14], tick: [7, 11] },
    leadBars: [0, 4],
    theme: false,
    trim: 0.72,
  },
  transit: {
    bpm: 124,
    progression: 'drive',
    chordBars: 1,
    floor: 0.48,
    react: 1,
    bass: [
      [0, 3, 0],
      [3, 3, 0],
      [6, 2, 2],
      [8, 2, 0],
      [11, 2, 1],
      [14, 2, 0],
    ],
    drums: { kick: [0, 6, 8], snare: [4, 12], shaker: [0, 2, 4, 6, 8, 10, 12, 14], tick: [3, 11] },
    leadBars: [2, 6],
    theme: false,
    trim: 0.72,
  },
  upgrade: {
    bpm: 88,
    progression: 'calm',
    chordBars: 1,
    floor: 0.5,
    react: 0,
    bass: [
      [0, 3, 0],
      [6, 2, 1],
      [8, 3, 0],
      [14, 2, 2],
    ],
    drums: { kick: [0, 10], tick: [4, 12], shaker: [2, 6, 10, 14] },
    leadBars: [4],
    theme: false,
    trim: 0.8,
  },
  finale: {
    bpm: 134,
    progression: 'drive',
    chordBars: 2,
    floor: 0.62,
    react: 0.8,
    bass: [
      [0, 2, 0],
      [2, 2, 0],
      [4, 2, 1],
      [6, 2, 2],
      [8, 2, 0],
      [10, 2, 0],
      [12, 2, 1],
      [14, 2, 2],
    ],
    drums: {
      kick: [0, 4, 8, 12],
      snare: [4, 12],
      shaker: [2, 6, 10, 14],
      tick: [3, 7, 11],
      tom: [13, 14, 15],
    },
    leadBars: [0, 2, 4, 6],
    theme: true,
    trim: 0.72,
  },
  ending: {
    bpm: 112,
    progression: 'grand',
    chordBars: 1,
    floor: 0.85,
    react: 0,
    bass: [
      [0, 3, 0],
      [4, 2, 2],
      [8, 3, 1],
      [12, 2, 2],
    ],
    drums: { kick: [0, 8], snare: [4, 12], shaker: [2, 6, 10, 14], tick: [6, 7, 14] },
    leadBars: [0, 2, 4, 6],
    theme: true,
    trim: 0.72,
  },
};

/** Intensity at which each layer starts to appear and where it is fully in. */
const LAYER_RANGE: Record<LayerId, readonly [number, number]> = {
  pad: [-1, 0],
  bass: [0.1, 0.35],
  arp: [0.2, 0.5],
  lead: [0.25, 0.5],
  perc: [0.38, 0.65],
};
const TUNING = {
  fullSpeedW: 2.8,
  speedWeight: 0.65,
  dangerWeight: 0.5,
  paceWeight: 0.25,
  /** Pace at which the music is as fast as it gets, and how much faster that is. */
  fullPace: 3.5,
  paceTempo: 0.22,
  padCentre: 60,
  bassFloor: 33,
  /** Moods rooted above this play their tunes an octave lower, so nothing gets shrill. */
  highRoot: 53,
  humanizeBeats: 0.012,
  dinerSwing: 0.16,
};

const hurry = (pace: number): number => clamp((pace - 1) / (TUNING.fullPace - 1), 0, 1);

/** Beats per minute; songs that react to flying speed up with the game clock. */
export const tempo = (mode: MusicMode, pace: number): number => {
  const a = ARRANGEMENTS[mode];
  return a.bpm * (1 + TUNING.paceTempo * hurry(pace) * a.react);
};

export const intensity = (mode: MusicMode, w: number, danger: number, pace = 1): number => {
  const a = ARRANGEMENTS[mode];
  const drive =
    TUNING.speedWeight * clamp(w / TUNING.fullSpeedW, 0, 1) +
    TUNING.dangerWeight * clamp(danger, 0, 1) +
    TUNING.paceWeight * hurry(pace);
  return a.floor + (1 - a.floor) * a.react * clamp(drive, 0, 1);
};

export const layerGain = (layer: LayerId, level: number): number => {
  const [lo, hi] = LAYER_RANGE[layer];
  return smoothstep(lo, hi, level);
};

/** MIDI note of a scale degree; degrees beyond the scale continue into other octaves. */
export function degreeToMidi(mood: Mood, degree: number): number {
  const n = mood.scale.length;
  const octave = Math.floor(degree / n);
  return mood.root + 12 * octave + mood.scale[degree - octave * n]!;
}

export interface Note {
  layer: LayerId;
  /** Beats from the start of the bar. */
  beat: number;
  beats: number;
  velocity: number;
  /** One pitch, or a whole pad chord. Empty for drums. */
  midi: number[];
  drum?: Drum;
  /** Lead only: later pitches of the same breath, slid into without a new attack. */
  slides?: Array<{ beat: number; midi: number }>;
}

export interface SongKey {
  mode: MusicMode;
  region: RegionId;
  seed: number;
}

export const chordRoot = (song: SongKey, bar: number): number => {
  const a = ARRANGEMENTS[song.mode];
  const chords = MOODS[song.region].progressions[a.progression];
  return chords[Math.floor(bar / a.chordBars) % chords.length]!;
};

/** The game's tune, in scale degrees: a swoop up and over, like a sling around a planet. */
const THEME: Phrase[] = [
  [
    [0, 1.5, 4],
    [1.5, 0.5, 6],
    [2, 1, 7],
    [3, 1, 9],
    [4, 2.5, 8],
  ],
  [
    [0, 1.5, 4],
    [1.5, 0.5, 6],
    [2, 1, 7],
    [3, 1, 8],
    [4, 2.5, 11],
  ],
  [
    [0, 1, 11],
    [1, 0.5, 9],
    [1.5, 1.5, 8],
    [3, 1, 7],
    [4, 1, 9],
    [5, 2, 8],
  ],
  [
    [0, 1.5, 4],
    [1.5, 0.5, 5],
    [2, 1, 6],
    [3, 1, 4],
    [4, 3, 7],
  ],
];
/** Two-bar lead phrases: [beat, length, scale degree]. */
type Phrase = Array<readonly [beat: number, beats: number, degree: number]>;
const RHYTHMS: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  [
    [0, 2],
    [2, 1],
    [3, 1],
    [4, 3],
  ],
  [
    [0.5, 1],
    [1.5, 0.5],
    [2, 2],
    [4, 1.5],
    [5.5, 1.5],
  ],
  [
    [0, 1.5],
    [1.5, 1.5],
    [3, 1],
    [4, 2.5],
  ],
  [
    [1, 1],
    [2, 1],
    [3, 0.5],
    [3.5, 0.5],
    [4, 3],
  ],
];
const CONTOURS: ReadonlyArray<readonly number[]> = [
  [0, 2, 1, 4, 2],
  [4, 3, 2, 1, 0],
  [0, 1, 2, 4, 6],
  [2, 4, 3, 1, 2],
  [4, 2, 4, 5, 4],
];
const ARPS: ReadonlyArray<readonly number[]> = [
  [0, 2, 1, 3, 2, 4, 3, 5],
  [0, 1, 2, 3, 4, 3, 2, 1],
  [0, 3, 1, 4, 2, 5, 1, 3],
  [2, 0, 3, 1, 4, 2, 5, 3],
];

/** Nearest chord tone (root, third, fifth of any octave) to a scale degree. */
function snapToChord(degree: number, root: number, size: number): number {
  let best = degree;
  let distance = Number.POSITIVE_INFINITY;
  for (let d = degree - 2; d <= degree + 2; d++) {
    const inChord = [0, 2, 4].includes((((d - root) % size) + size) % size);
    if (inChord && Math.abs(d - degree) < distance) {
      best = d;
      distance = Math.abs(d - degree);
    }
  }
  return best;
}

function leadPhrase(song: SongKey, bar: number): Phrase {
  const section = Math.floor(bar / SECTION_BARS);
  const place = bar % SECTION_BARS;
  const mood = MOODS[song.region];
  const size = mood.scale.length;
  let phrase: Phrase;
  if (ARRANGEMENTS[song.mode].theme && section % 2 === 0) {
    phrase = THEME[(place / 2) % THEME.length]!;
  } else {
    // The same motif answers itself later in the section, with a different ending.
    const rng = makeRng(derive(song.seed, 'lead', song.mode, song.region, section));
    const rhythm = rng.pick(RHYTHMS);
    const contour = rng.pick(CONTOURS);
    const base = rng.int(3, 6);
    const lift = place >= SECTION_BARS / 2 ? rng.int(1, 2) : 0;
    phrase = rhythm.map(
      ([beat, beats], i) =>
        [beat, beats, base + contour[i]! + (i >= rhythm.length - 2 ? lift : 0)] as const,
    );
  }
  return phrase.map(([beat, beats, degree]) => {
    const root = chordRoot(song, bar + Math.floor(beat / BEATS_PER_BAR));
    const strong = beat % 2 === 0 || beats >= 1.5;
    return [beat, beats, strong ? snapToChord(degree, root, size) : degree] as const;
  });
}

/** Everything that sounds in one bar, in beat order. */
export function composeBar(song: SongKey, bar: number): Note[] {
  const mood = MOODS[song.region];
  const a = ARRANGEMENTS[song.mode];
  const rng = makeRng(derive(song.seed, 'bar', song.mode, song.region, bar));
  const phraseRng = makeRng(
    derive(song.seed, 'arp', song.mode, song.region, Math.floor(bar / BEATS_PER_BAR)),
  );
  const root = chordRoot(song, bar);
  const place = bar % SECTION_BARS;
  const stepBeats = BEATS_PER_BAR / STEPS_PER_BAR;
  const octave = mood.root > TUNING.highRoot ? 0 : 12;
  const notes: Note[] = [];
  /** Off-beats lean late in the diner. */
  const beatOf = (step: number) => {
    const late = mood.oompah && step % 4 === 2 ? TUNING.dinerSwing : 0;
    return step * stepBeats + late + rng.float() * TUNING.humanizeBeats;
  };

  if (bar % a.chordBars === 0) {
    // Seventh or ninth on top, every tone in the octave around the centre: smooth voice leading.
    const color = rng.chance(0.5) ? 6 : 8;
    const midi = [0, 2, 4, color].map((t) => {
      const m = degreeToMidi(mood, root + t);
      return m - 12 * Math.round((m - TUNING.padCentre) / 12);
    });
    notes.push({
      layer: 'pad',
      beat: 0,
      beats: BEATS_PER_BAR * a.chordBars,
      velocity: 1,
      midi: [...new Set(midi)].sort((x, y) => x - y),
    });
  }

  let low = degreeToMidi(mood, root);
  while (low - 12 >= TUNING.bassFloor) low -= 12;
  const bass: Arrangement['bass'] = mood.oompah
    ? [
        [0, 3, 0],
        [8, 3, 1],
      ]
    : a.bass;
  for (const [step, steps, tone] of bass) {
    notes.push({
      layer: 'bass',
      beat: beatOf(step),
      beats: steps * stepBeats * 0.92,
      velocity: step % 8 === 0 ? 1 : 0.75,
      midi: [low + [0, 7, 12][tone]!],
    });
  }

  const arpDegree = (tone: number) => root + [0, 2, 4][tone % 3]! + 7 * Math.floor(tone / 3);
  if (mood.oompah) {
    for (const step of [4, 12])
      for (const tone of [3, 4, 5])
        notes.push({
          layer: 'arp',
          beat: beatOf(step),
          beats: 0.3,
          velocity: 0.55,
          midi: [degreeToMidi(mood, arpDegree(tone))],
        });
  }
  const pattern = phraseRng.pick(ARPS);
  const busy = clamp(mood.density * (0.5 + a.floor), 0, 1);
  for (let step = 0; step < STEPS_PER_BAR; step++) {
    const eighth = step % 2 === 0;
    const wanted = eighth ? 0.45 + 0.55 * busy : 0.5 * (busy - 0.3);
    // The rhythm repeats for four bars; only the chord under it moves.
    if (!phraseRng.chance(wanted)) continue;
    const tone = pattern[Math.floor(step / 2) % pattern.length]! + (eighth ? 0 : 1);
    notes.push({
      layer: 'arp',
      beat: beatOf(step),
      beats: 0.5,
      velocity: (step % 4 === 0 ? 0.9 : 0.65) * rng.range(0.85, 1),
      midi: [degreeToMidi(mood, arpDegree(tone)) + octave],
    });
  }

  if (a.leadBars.includes(place)) {
    const phrase = leadPhrase(song, bar);
    const [first, ...rest] = phrase;
    const last = phrase[phrase.length - 1]!;
    if (first)
      notes.push({
        layer: 'lead',
        beat: first[0],
        beats: last[0] + last[1] - first[0],
        velocity: 1,
        midi: [degreeToMidi(mood, first[2]) + octave],
        slides: rest.map(([beat, , d]) => ({ beat, midi: degreeToMidi(mood, d) + octave })),
      });
  }

  const hit = (drum: Drum, step: number, velocity: number) =>
    notes.push({ layer: 'perc', drum, beat: beatOf(step), beats: 0.25, velocity, midi: [] });
  for (const [drum, steps] of Object.entries(a.drums) as Array<[Drum, readonly number[]]>)
    for (const step of steps) {
      if (drum === 'tom' && place % 4 !== 3) continue;
      if (drum === 'tick' && !rng.chance(0.75)) continue;
      hit(drum, step, (step % 8 === 0 ? 1 : 0.75) * rng.range(0.85, 1));
    }
  if (mood.ominous && a.react > 0) for (const step of [0, 3, 10]) hit('tom', step, 0.8);

  return notes.sort((x, y) => x.beat - y.beat);
}
