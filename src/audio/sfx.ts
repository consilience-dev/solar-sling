/**
 * One recipe per sound. This file is the tuning data for the effects: each recipe lists its
 * voices, and `TRIM` holds the per-sound level set from the offline loudness report.
 * Pitched sounds use degrees of the current music's scale, so effects and score always agree.
 */
import type { DamageCause, DeathCause, GameEvent, GameEventType } from '@/contracts/events';
import type { ResourceKind } from '@/contracts/run';
import { clamp } from '@/core/dmath';
import { degreeToMidi, type Mood } from './compose';
import { type Bus, midiToHz, type Synth, type VoiceSpec } from './synth';

export type Medal = 0 | 1 | 2 | 3;
export type UiSound = 'uiHover' | 'uiSelect' | 'uiBack' | 'uiPurchase';

const TUNING = {
  leadIn: 0.004,
  /** Pickups closer together than this climb the scale. */
  streakSeconds: 1.3,
  streakSteps: 12,
  /** From this many in a chain, pickups gain a sparkle; the bonus tops out at `fullCombo`. */
  sparkleCombo: 3,
  fullCombo: 9,
  /** Rapidity gain that counts as a huge sling. */
  bigSling: 0.6,
  /** A perfect release has to gain at least this much rapidity to earn its fanfare. */
  fanfareGain: 0.01,
  /** Lowest seconds between two plays of the same sound; the sims can emit these every tick. */
  minGap: {
    scoop: 0.075,
    dockProgress: 0.16,
    heatWarning: 0.7,
    damage: 0.09,
    collision: 0.09,
    pickup: 0.045,
    ringPass: 0.05,
    snacksLow: 4,
    fuelEmpty: 2,
    uiHover: 0.04,
  } as Record<string, number>,
  defaultGap: 0.03,
  defaultTrim: 0.35,
  priority: { quiet: 2, normal: 5, loud: 7, critical: 9 },
};

/** Set from `node tools/audio-render.mjs`: brings each solo peak to between -12 and -3 dBFS. */
const TRIM: Record<string, number> = {
  tetherEngage: 0.42,
  'tetherRelease-perfect': 0.31,
  'tetherRelease-good': 0.3,
  'tetherRelease-ok': 0.64,
  'tetherRelease-bad': 0.45,
  tetherOverheat: 0.65,
  collision: 0.4,
  flareWarn: 0.47,
  shellHit: 0.56,
  exit: 0.5,
  dockProgress: 0.32,
  docked: 0.56,
  ringPass: 0.43,
  ringMiss: 0.32,
  flyby: 0.72,
  arrive: 0.26,
  'arrive-towed': 0.28,
  'pickup-fuel': 0.38,
  'pickup-snacks': 0.73,
  'pickup-scrap': 0.37,
  'pickup-exotic': 0.29,
  'pickup-boost': 0.55,
  'pickup-hull': 0.24,
  scoop: 0.31,
  boost: 0.44,
  'damage-planet': 0.53,
  'damage-star': 0.46,
  'damage-asteroid': 0.59,
  'damage-beam': 0.42,
  'damage-flare': 0.58,
  'damage-heat': 0.58,
  'damage-shell': 0.56,
  'damage-dust': 0.72,
  'damage-rogue': 0.54,
  'damage-debris': 0.51,
  bumper: 0.39,
  heatWarning: 0.41,
  stun: 0.65,
  fuelEmpty: 0.32,
  snacksLow: 0.51,
  'death-hull': 0.35,
  'death-horizon': 0.36,
  'death-starved': 0.4,
  uiHover: 0.3,
  uiSelect: 0.25,
  uiBack: 0.29,
  uiPurchase: 0.33,
  'ringPass-clean': 0.4,
  dodge: 0.66,
  dodgeReset: 0.41,
  demolish: 0.46,
  flowStart: 0.25,
  flowEnd: 0.54,
  heartbeat: 0.45,
  ratchet: 0.12,
  lamp: 0.45,
  overheatTick: 0.2,
  'medal-1': 0.2,
  'medal-2': 0.22,
  'medal-3': 0.24,
};

type Tone = Partial<Omit<VoiceSpec, 'src' | 'env' | 'filter'>> & {
  at?: number;
  attack?: number;
  release?: number;
  sustain?: number;
  filter?: VoiceSpec['filter'];
};

/** What a recipe can do. Times are seconds after the event. */
class Kit {
  constructor(
    private readonly synth: Synth,
    private readonly bus: Bus,
    private readonly time: number,
    private readonly trim: number,
    private readonly priority: number,
    private readonly mood: Mood,
  ) {}

  /** Frequency of a scale degree; 0 is the key note near middle C. */
  note(degree: number): number {
    return midiToHz(degreeToMidi(this.mood, degree) + (this.mood.root > 53 ? 0 : 12));
  }
  /** Like `note`, on the five notes of the scale that sound good in any order. */
  pent(step: number): number {
    const degrees = this.mood.scale[2] === 4 ? [0, 1, 2, 4, 5] : [0, 2, 3, 4, 6];
    return this.note(degrees[step % 5]! + 7 * Math.floor(step / 5));
  }

  /** The same sounds at this share of their level. */
  softer(share: number): Kit {
    const { synth, bus, time, trim, priority, mood } = this;
    return new Kit(synth, bus, time, trim * share, priority, mood);
  }

  private voice(src: VoiceSpec['src'], o: Tone): void {
    const { at = 0, attack = 0.004, release = 0.2, sustain = 0.7, level = 1, dur = 0.05 } = o;
    this.synth.play(
      {
        ...o,
        src,
        dur,
        level: level * this.trim,
        env: { attack, decay: Math.max(dur, 0.06), sustain, release },
      },
      this.time + at,
      this.bus,
      this.priority,
    );
  }
  osc(type: OscillatorType, freq: number | number[], o: Tone & { spread?: number } = {}): void {
    const { spread, ...rest } = o;
    const freqs = Array.isArray(freq) ? freq : [freq];
    this.voice({ kind: 'osc', type, freqs, spread }, rest);
  }
  /** Glassy or metallic, depending on the ratio. */
  bell(freq: number, o: Tone & { ratio?: number; index?: number } = {}): void {
    const { ratio = 3, index = 1.2, ...rest } = o;
    this.voice(
      { kind: 'fm', freq, ratio, index, indexEnd: 0.03, indexTime: 0.22 },
      { release: 0.7, verb: 0.35, tuned: true, ...rest },
    );
  }
  air(o: Tone & { pink?: boolean } = {}): void {
    const { pink, ...rest } = o;
    this.voice({ kind: 'noise', color: pink ? 'pink' : 'white' }, rest);
  }
  /** Filtered noise that sweeps from one pitch to another. */
  whoosh(from: number, to: number, seconds: number, o: Tone = {}): void {
    this.air({
      pink: true,
      attack: seconds * 0.35,
      dur: seconds * 0.5,
      release: seconds * 0.6,
      filter: { type: 'bandpass', from, to, time: seconds, q: 1.4 },
      verb: 0.25,
      ...o,
    });
  }
  thump(from: number, to: number, seconds: number, o: Tone = {}): void {
    this.osc('sine', from, {
      glide: [{ at: seconds * 0.5, ratio: to / from }],
      dur: seconds * 0.3,
      release: seconds,
      ...o,
    });
  }
}

/** Line crack on release: a fast rip of air ending in a snap, bigger with the gain. */
const whip = (k: Kit, size: number): void => {
  k.whoosh(500, 3000 + 2500 * size, 0.14, { attack: 0.03, level: 0.5 + 0.9 * size });
  k.air({
    at: 0.1,
    level: 0.25 + 0.75 * size,
    dur: 0.008,
    release: 0.05 + 0.1 * size,
    filter: { type: 'bandpass', from: 2600 - 900 * size, q: 0.8 },
    verb: 0.3 + 0.4 * size,
  });
  k.thump(150 + 60 * size, 38, 0.3 + 0.4 * size, { at: 0.1, level: 0.35 + 0.75 * size });
};

/** Toy brass section. */
const brass = (k: Kit, degrees: number[], at: number, dur: number): void => {
  k.osc(
    'sawtooth',
    degrees.map((d) => k.note(d)),
    {
      at,
      spread: 12,
      attack: 0.02,
      dur,
      release: 0.25,
      filter: { type: 'lowpass', from: 700, to: 2600, time: 0.09 },
      verb: 0.35,
      level: 0.9,
    },
  );
};

type Recipe<E> = (k: Kit, e: E, context: { streak: number }) => void;
type EventOf<T extends GameEventType> = Extract<GameEvent, { type: T }>;

const pickupVoices: Record<ResourceKind, (k: Kit, f: number) => void> = {
  // A bubble of propellant.
  fuel: (k, f) => {
    k.osc('sine', f, { glide: [{ at: 0.09, ratio: 1.5 }], dur: 0.06, release: 0.16, tuned: true });
    k.bell(f * 2, { at: 0.05, level: 0.35, release: 0.35 });
  },
  // A crunchy little "nom".
  snacks: (k, f) => {
    k.osc('triangle', f, {
      dur: 0.09,
      release: 0.12,
      filter: { type: 'bandpass', from: 500, to: 1900, time: 0.09, q: 1.6 },
      level: 1.5,
      tuned: true,
    });
    k.air({ level: 0.35, dur: 0.02, release: 0.05, filter: { type: 'bandpass', from: 2400 } });
    k.bell(f * 1.5, { at: 0.09, level: 0.5, release: 0.3, ratio: 2 });
  },
  // Two bits of metal.
  scrap: (k, f) => {
    k.bell(f, { ratio: 2.41, index: 1.6, release: 0.4, verb: 0.15 });
    k.bell(f * 2, { ratio: 1.41, index: 0.8, at: 0.035, level: 0.35, release: 0.2, verb: 0.15 });
  },
  // Rare: a slow shimmer that lingers.
  exotic: (k, f) => {
    for (const [i, r] of [1, 1.5, 2, 3].entries())
      k.bell(f * r, { at: i * 0.07, level: 0.7 - i * 0.12, release: 1.6, verb: 0.8, echo: 0.4 });
  },
  boost: (k, f) => {
    k.osc('sawtooth', f / 2, {
      spread: 12,
      glide: [{ at: 0.2, ratio: 3 }],
      dur: 0.16,
      release: 0.16,
      filter: { type: 'lowpass', from: 700, to: 3600, time: 0.2 },
      level: 0.6,
      tuned: true,
    });
    k.bell(f * 2, { at: 0.17, level: 0.6 });
  },
  // A warm hug.
  hull: (k, f) => {
    k.osc('triangle', [f / 2, (f * 3) / 4, f], {
      attack: 0.03,
      dur: 0.22,
      release: 0.5,
      verb: 0.5,
      tuned: true,
    });
    k.bell(f * 2, { at: 0.08, level: 0.35 });
  },
};

const crunch = (k: Kit, tone: number, o: Tone = {}): void => {
  k.thump(170, 48, 0.35, { level: 1, ...o });
  k.air({
    pink: true,
    level: 0.9,
    dur: 0.04,
    release: 0.28,
    filter: { type: 'lowpass', from: tone * 2, to: tone * 0.3, time: 0.25 },
    verb: 0.2,
  });
};
const zap = (k: Kit, from: number, to: number): void => {
  k.osc('sawtooth', from, {
    spread: 30,
    glide: [{ at: 0.22, ratio: to / from }],
    tremolo: { rate: 34, depth: 0.6 },
    dur: 0.14,
    release: 0.16,
    filter: { type: 'lowpass', from: 2400, to: 500, time: 0.25 },
    verb: 0.2,
  });
};
const sizzle = (k: Kit): void => {
  k.air({
    dur: 0.18,
    release: 0.3,
    tremolo: { rate: 23, depth: 0.7 },
    filter: { type: 'highpass', from: 2600 },
    level: 0.5,
  });
};

const damageVoices: Record<DamageCause, (k: Kit) => void> = {
  planet: (k) => crunch(k, 900),
  asteroid: (k) => crunch(k, 1600, { level: 0.8 }),
  rogue: (k) => crunch(k, 700),
  debris: (k) => {
    crunch(k, 2200, { level: 0.7 });
    k.bell(420, { ratio: 1.41, index: 2, level: 0.35, release: 0.25, tuned: false });
  },
  star: (k) => {
    crunch(k, 1200);
    sizzle(k);
  },
  heat: (k) => {
    sizzle(k);
    k.thump(140, 60, 0.3, { level: 0.8 });
  },
  dust: (k) => {
    k.air({ pink: true, dur: 0.08, release: 0.2, filter: { type: 'bandpass', from: 1100 } });
    k.thump(120, 60, 0.22, { level: 0.6 });
  },
  beam: (k) => {
    zap(k, 1100, 130);
    k.thump(150, 50, 0.3, { level: 0.8 });
  },
  flare: (k) => {
    k.whoosh(500, 2600, 0.45, { level: 1.4 });
    k.thump(150, 50, 0.35);
  },
  shell: (k) => {
    k.thump(110, 34, 0.7);
    k.whoosh(1400, 180, 0.6);
  },
};

const deathVoices: Record<DeathCause, (k: Kit) => void> = {
  // The saucer comes apart: boom, scattering parts, one last theremin sigh.
  hull: (k) => {
    k.thump(130, 28, 1.4);
    k.air({
      pink: true,
      level: 1.1,
      dur: 0.12,
      release: 1.5,
      filter: { type: 'lowpass', from: 2400, to: 120, time: 1.2 },
      verb: 0.6,
    });
    for (const [i, f] of [930, 610, 1240, 480].entries())
      k.bell(f, {
        at: 0.16 + i * 0.13,
        ratio: 1.41,
        level: 0.22,
        release: 0.4,
        pan: i % 2 ? 0.6 : -0.6,
      });
    k.osc('triangle', k.note(4), {
      at: 0.5,
      attack: 0.08,
      glide: [{ at: 1.5, ratio: 0.3 }],
      vibrato: { rate: 6, cents: 45, delay: 0.1 },
      dur: 1.2,
      release: 0.5,
      level: 0.4,
      verb: 0.6,
    });
  },
  // Falling in: pitch sinks and the pulses stretch apart, as time does at a horizon.
  horizon: (k) => {
    k.osc('sawtooth', [k.note(0), k.note(4)], {
      spread: 16,
      attack: 0.05,
      glide: [{ at: 3.4, ratio: 0.09 }],
      dur: 2.8,
      release: 0.9,
      filter: { type: 'lowpass', from: 2200, to: 90, time: 3.4 },
      level: 0.6,
      verb: 0.7,
    });
    let at = 0;
    for (let i = 0; i < 7; i++) {
      k.thump(95 - i * 7, 34, 0.35 + i * 0.05, { at, level: 0.8 - i * 0.08 });
      at += 0.12 * 1.5 ** i;
    }
  },
  // Sad trombone, then an empty stomach.
  starved: (k) => {
    for (const [i, step] of [0, -1, -2, -3].entries()) {
      const last = i === 3;
      k.osc('sawtooth', k.note(4) * 2 ** ((step - 12) / 12), {
        at: i * 0.34,
        attack: 0.03,
        glide: [
          { at: 0.001, ratio: 0.95 },
          { at: 0.07, ratio: 1 },
        ],
        vibrato: { rate: last ? 5 : 6, cents: last ? 60 : 12, delay: 0.1 },
        dur: last ? 0.95 : 0.24,
        release: last ? 0.4 : 0.09,
        filter: { type: 'lowpass', from: 420, to: 1300, time: 0.12, q: 3 },
        verb: 0.3,
      });
    }
    rumble(k, 2.35);
  },
};

/** A comic stomach growl: a low wobble squeezed through a vowel-like filter. */
const rumble = (k: Kit, at = 0): void => {
  k.osc('sawtooth', 62, {
    at,
    attack: 0.08,
    glide: [
      { at: 0.25, ratio: 1.5 },
      { at: 0.5, ratio: 0.9 },
      { at: 0.75, ratio: 1.7 },
      { at: 1.05, ratio: 0.7 },
    ],
    tremolo: { rate: 15, depth: 0.8 },
    dur: 0.85,
    release: 0.25,
    filter: { type: 'bandpass', from: 170, to: 420, time: 0.8, q: 2.2 },
    level: 2,
  });
  k.osc('sine', 150, {
    at: at + 1.02,
    glide: [{ at: 0.1, ratio: 2.3 }],
    dur: 0.05,
    release: 0.09,
    level: 0.45,
  });
};

/**
 * Every event type must appear here (the compiler checks it); `null` marks one as silent on purpose.
 */
export const EVENT_SOUNDS: { [T in GameEventType]: Recipe<EventOf<T>> | null } = {
  tetherEngage: (k, e) => {
    // Latch click, then an upward twang; tight rings sound higher.
    const f = k.note(0) * (1 + 0.6 / (1 + Math.max(e.radius, 0) / 20));
    k.air({ level: 0.5, dur: 0.008, release: 0.03, filter: { type: 'bandpass', from: 2600 } });
    k.osc('triangle', f / 2, {
      glide: [{ at: 0.1, ratio: 2 }],
      dur: 0.09,
      release: 0.22,
      verb: 0.2,
      tuned: true,
    });
  },
  tetherRelease: (k, e) => {
    const size = clamp(e.dw / TUNING.bigSling, 0, 1);
    switch (e.quality) {
      case 'perfect':
        whip(k, size);
        k.whoosh(350, 2400 + 1600 * size, 0.6 + 0.5 * size, { level: 0.5 + 0.7 * size });
        for (let i = 0; i < 5; i++)
          k.bell(k.note([0, 2, 4, 7, 9][i]!) * 2, {
            at: 0.02 + i * 0.055,
            level: 0.6,
            release: 0.9,
            echo: 0.35,
            pan: (i - 2) * 0.25,
          });
        break;
      case 'good':
        whip(k, size);
        k.bell(k.note(0) * 2, { level: 0.35 + 0.4 * size });
        k.bell(k.note(4) * 2, { at: 0.08, level: 0.35 + 0.4 * size });
        break;
      case 'ok':
        k.whoosh(300, 1000 + 1200 * size, 0.35, { level: 0.6 + 0.6 * size });
        k.bell(k.note(0), { level: 0.7, release: 0.4 });
        break;
      case 'bad':
        // Deflating "bwoomp".
        k.osc('triangle', k.note(2), {
          glide: [{ at: 0.34, ratio: 0.42 }],
          vibrato: { rate: 9, cents: 50, delay: 0.05 },
          dur: 0.26,
          release: 0.16,
        });
        k.whoosh(900, 220, 0.4, { level: 0.6 });
        break;
    }
  },
  tetherOverheat: (k) => {
    k.osc('sawtooth', k.note(4), {
      spread: 24,
      glide: [{ at: 0.3, ratio: 0.4 }],
      tremolo: { rate: 19, depth: 0.7 },
      dur: 0.22,
      release: 0.15,
      filter: { type: 'lowpass', from: 1800, to: 500, time: 0.3 },
      level: 0.7,
    });
    k.air({
      at: 0.08,
      attack: 0.02,
      dur: 0.16,
      release: 0.5,
      level: 0.45,
      filter: { type: 'highpass', from: 3200 },
    });
  },
  // The matching damage or bumper event carries the detail; this is only the body of the hit.
  collision: (k) => k.thump(120, 42, 0.3),
  flareWarn: (k) => {
    for (const i of [0, 1, 2])
      k.osc('triangle', k.note(i % 2 ? 5 : 4) * 2, {
        at: i * 0.13,
        dur: 0.07,
        release: 0.07,
        filter: { type: 'lowpass', from: 2600 },
        verb: 0.2,
      });
  },
  shellHit: (k) => {
    k.thump(100, 30, 0.9);
    k.whoosh(1700, 160, 0.8);
  },
  exit: (k, e) => {
    const speed = clamp(e.w / 3, 0, 1);
    k.whoosh(260, 2200 + 2200 * speed, 1, { level: 1.1, verb: 0.5 });
    for (const [i, d] of [0, 4, 7].entries())
      k.bell(k.note(d), { at: i * 0.09, level: 0.5, release: 1.2, echo: 0.4 });
  },
  dockProgress: (k, e) =>
    k.osc('triangle', k.pent(Math.round(clamp(e.fraction, 0, 1) * 7)), {
      dur: 0.03,
      release: 0.08,
      tuned: true,
    }),
  docked: (k) => {
    k.thump(110, 60, 0.18, { level: 0.8 });
    // The kiosk's door chime.
    k.bell(k.note(4) * 2, { at: 0.12, ratio: 2, level: 0.7, release: 0.9 });
    k.bell(k.note(2) * 2, { at: 0.34, ratio: 2, level: 0.7, release: 1.2 });
  },
  ringPass: (k, e) => {
    const f = k.pent(e.index + 2);
    k.bell(f, { level: 0.8, echo: 0.25 });
    k.bell(f * 1.5, { at: 0.05, level: 0.45, echo: 0.25 });
    if (!e.clean) return;
    // Dead centre: the same chime, then a sparkle an octave up.
    k.bell(f * 2, { at: 0.1, level: 0.5, release: 1, echo: 0.4, pan: -0.4 });
    k.bell(f * 3, { at: 0.15, level: 0.3, release: 1.2, echo: 0.4, pan: 0.4 });
  },
  // A quick barrel flip: air rushes up and back down around a rubbery hop.
  dodge: (k) => {
    k.whoosh(420, 2600, 0.16, { attack: 0.02, level: 1.2, pan: -0.3 });
    k.whoosh(2400, 500, 0.24, { at: 0.12, level: 0.9, pan: 0.3 });
    k.osc('triangle', k.note(0), {
      glide: [
        { at: 0.07, ratio: 1.6 },
        { at: 0.2, ratio: 0.9 },
      ],
      dur: 0.13,
      release: 0.12,
      level: 0.55,
      tuned: true,
    });
  },
  // Always lands on top of a ring, flyby or smash, so it is just a bright snap above them.
  dodgeReset: (k) => {
    k.air({ level: 0.35, dur: 0.006, release: 0.025, filter: { type: 'bandpass', from: 3200 } });
    k.bell(k.note(4) * 2, { at: 0.02, ratio: 2, level: 0.8, release: 0.22, verb: 0.15 });
  },
  // Satisfying, not painful: a crack, scattering scrap, and a happy rising pair.
  demolish: (k) => {
    k.thump(210, 60, 0.28);
    k.air({ level: 0.8, dur: 0.025, release: 0.16, filter: { type: 'bandpass', from: 1900 } });
    for (const [i, f] of [760, 1130, 590].entries())
      k.bell(f, {
        at: 0.03 + i * 0.05,
        ratio: 1.41,
        level: 0.3,
        release: 0.25,
        tuned: false,
        pan: (i - 1) * 0.6,
      });
    k.bell(k.note(4), { at: 0.12, level: 0.55, release: 0.3 });
    k.bell(k.note(7), { at: 0.19, level: 0.6, release: 0.6 });
  },
  // Slipping into the groove: a soft chord opens upward.
  flowStart: (k) => {
    k.osc('triangle', [k.note(0), k.note(4), k.note(8)], {
      attack: 0.18,
      dur: 0.45,
      release: 0.9,
      filter: { type: 'lowpass', from: 500, to: 3200, time: 0.5 },
      verb: 0.7,
      tuned: true,
    });
    for (const [i, d] of [4, 7, 8, 11].entries())
      k.bell(k.note(d) * 2, { at: 0.1 + i * 0.06, level: 0.22, release: 0.9, echo: 0.4 });
  },
  // A breath out. Losing flow is a pity, not a punishment.
  flowEnd: (k) => {
    k.whoosh(1500, 300, 0.45, { level: 0.8 });
    k.osc('triangle', k.note(4), {
      attack: 0.03,
      glide: [{ at: 0.3, ratio: 0.75 }],
      dur: 0.2,
      release: 0.3,
      level: 0.5,
      verb: 0.4,
    });
  },
  ringMiss: (k) => {
    k.osc('triangle', k.note(2), { dur: 0.07, release: 0.1, tuned: true });
    k.osc('triangle', k.note(0), { at: 0.12, dur: 0.1, release: 0.18, tuned: true });
  },
  flyby: (k) => {
    // Doppler: high on approach, low once past, crossing from left to right.
    k.osc('sawtooth', 330, {
      spread: 20,
      attack: 0.22,
      glide: [
        { at: 0.2, ratio: 1.02 },
        { at: 0.42, ratio: 0.62 },
      ],
      dur: 0.3,
      release: 0.4,
      filter: { type: 'lowpass', from: 1500, to: 420, time: 0.5 },
      level: 0.6,
    });
    k.whoosh(700, 2300, 0.4, { pan: -0.5 });
    k.whoosh(2300, 380, 0.6, { at: 0.2, pan: 0.5 });
  },
  arrive: (k, e) => {
    if (e.towed) {
      // Two honks from the tow truck.
      for (const at of [0, 0.22])
        k.osc('sawtooth', [k.note(-3), k.note(-1)], {
          at,
          attack: 0.015,
          dur: at ? 0.32 : 0.12,
          release: 0.08,
          filter: { type: 'lowpass', from: 1100, q: 2 },
          verb: 0.2,
        });
      return;
    }
    const notes = 2 + Math.round(clamp(e.entryQuality, 0, 1) * 3);
    k.osc('triangle', [k.note(0) / 2, k.note(4) / 2], {
      attack: 0.05,
      dur: 0.4,
      release: 0.9,
      verb: 0.6,
      level: 0.8,
    });
    for (let i = 0; i < notes; i++)
      k.bell(k.note([0, 4, 7, 9, 11][i]!), { at: i * 0.1, level: 0.6, release: 1, echo: 0.3 });
  },
  pickup: (k, e, { streak }) => {
    pickupVoices[e.kind](k, k.pent(streak));
    const chain = streak + 1;
    if (chain < TUNING.sparkleCombo) return;
    const glow = clamp(chain / TUNING.fullCombo, 0, 1);
    k.bell(k.pent(streak + 2) * 2, { at: 0.05, level: 0.3 * glow, release: 0.5, echo: 0.35 });
  },
  scoop: (k, e, { streak }) =>
    k.osc('sine', k.pent(5 + ((streak * 2) % 5)) * (e.kind === 'fuel' ? 1 : 1.5), {
      glide: [{ at: 0.04, ratio: 1.25 }],
      dur: 0.02,
      release: 0.06,
    }),
  boost: (k, e) => {
    const punch = clamp(e.oberth - 1, 0, 1);
    k.thump(190, 40, 0.5);
    k.whoosh(300, 3200 + 1200 * punch, 0.7, { attack: 0.02, level: 1.2 });
    k.osc('sawtooth', k.note(0) / 2, {
      spread: 18,
      glide: [{ at: 0.35, ratio: 2 + punch }],
      dur: 0.28,
      release: 0.3,
      filter: { type: 'lowpass', from: 500, to: 2600, time: 0.35 },
      level: 0.5,
      verb: 0.3,
    });
  },
  // Less than one whole piece of the hull is a light knock.
  damage: (k, e) => damageVoices[e.cause](k.softer(clamp(e.amount, 0, 1))),
  bumper: (k) =>
    k.osc('sine', 190, {
      glide: [
        { at: 0.08, ratio: 2.1 },
        { at: 0.18, ratio: 1.2 },
        { at: 0.28, ratio: 1.9 },
      ],
      dur: 0.2,
      release: 0.2,
      verb: 0.15,
    }),
  heatWarning: (k, e) => {
    for (const at of [0, 0.11])
      k.osc('triangle', k.note(4) * (1 + 0.25 * clamp(e.level, 0, 1)), {
        at,
        dur: 0.05,
        release: 0.06,
        filter: { type: 'lowpass', from: 2400 },
      });
    sizzle(k);
  },
  stun: (k, e) => {
    zap(k, 620, 90);
    // Little birds around the saucer.
    for (let i = 0; i < 4; i++)
      k.osc('sine', k.note(9 + (i % 2) * 2), {
        at: 0.2 + i * Math.min(e.seconds / 5, 0.16),
        glide: [{ at: 0.05, ratio: 1.2 }],
        dur: 0.04,
        release: 0.06,
        level: 0.3,
        pan: i % 2 ? 0.6 : -0.6,
      });
  },
  fuelEmpty: (k) => {
    // Sputter, sputter, stop.
    for (const [i, at] of [0, 0.13, 0.31].entries())
      k.osc('sawtooth', 105 - i * 18, {
        at,
        glide: [{ at: 0.09, ratio: 0.7 }],
        dur: 0.06,
        release: 0.06,
        filter: { type: 'lowpass', from: 900, q: 2 },
      });
    k.osc('triangle', k.note(0), {
      at: 0.52,
      glide: [{ at: 0.4, ratio: 0.5 }],
      dur: 0.3,
      level: 0.6,
    });
  },
  snacksLow: (k) => {
    rumble(k);
    k.bell(k.note(2), { at: 1.25, level: 0.4, release: 0.4 });
    k.bell(k.note(0), { at: 1.4, level: 0.4, release: 0.6 });
  },
  death: (k, e) => deathVoices[e.cause](k),
};

const PRIORITY: Partial<Record<GameEventType, number>> = {
  scoop: TUNING.priority.quiet,
  dockProgress: TUNING.priority.quiet,
  dodgeReset: TUNING.priority.quiet,
  dodge: TUNING.priority.loud,
  demolish: TUNING.priority.loud,
  collision: TUNING.priority.quiet,
  tetherRelease: TUNING.priority.loud,
  damage: TUNING.priority.loud,
  flareWarn: TUNING.priority.loud,
  heatWarning: TUNING.priority.loud,
  boost: TUNING.priority.loud,
  death: TUNING.priority.critical,
};

const UI_SOUNDS: Record<UiSound, (k: Kit) => void> = {
  uiHover: (k) => k.osc('sine', k.note(4) * 2, { dur: 0.012, release: 0.05 }),
  uiSelect: (k) => {
    k.bell(k.note(0) * 2, { ratio: 2, release: 0.25, verb: 0.15 });
    k.bell(k.note(4) * 2, { at: 0.06, ratio: 2, release: 0.35, verb: 0.15 });
  },
  uiBack: (k) => {
    k.bell(k.note(4), { ratio: 2, release: 0.2, verb: 0.15 });
    k.bell(k.note(0), { at: 0.06, ratio: 2, release: 0.3, verb: 0.15 });
  },
  uiPurchase: (k) => {
    // Cosmic cash register.
    k.air({ level: 0.4, dur: 0.01, release: 0.04, filter: { type: 'bandpass', from: 3000 } });
    for (const [i, d] of [0, 2, 4, 7].entries())
      k.bell(k.note(d) * 2, { at: 0.05 + i * 0.05, level: 0.7, release: i === 3 ? 0.9 : 0.25 });
  },
};

/** Stage-end stings. Each medal is the one below it plus more band. */
const MEDALS: Record<Exclude<Medal, 0>, (k: Kit) => void> = {
  1: (k) => {
    k.osc('triangle', [k.note(0) / 2, k.note(4) / 2], {
      at: 0.14,
      dur: 0.3,
      release: 0.6,
      verb: 0.4,
    });
    k.bell(k.note(4), { ratio: 2, release: 0.4 });
    k.bell(k.note(7), { at: 0.14, ratio: 2, release: 0.9 });
  },
  2: (k) => {
    brass(k, [0, 2, 4], 0.28, 0.4);
    for (const [i, d] of [4, 7, 9].entries())
      k.bell(k.note(d), {
        at: i * 0.14,
        ratio: 2,
        level: 0.9,
        release: i === 2 ? 1.2 : 0.4,
        echo: 0.25,
      });
  },
  // The opening of the title tune at a gallop, landing on a big chord.
  3: (k) => {
    for (const [i, d] of [4, 6, 7, 9].entries()) {
      brass(k, [d], i * 0.12, 0.08);
      k.bell(k.note(d) * 2, { at: i * 0.12, level: 0.5, release: 0.4 });
    }
    k.thump(140, 45, 0.6, { at: 0.5 });
    brass(k, [0, 4, 7, 9, 11], 0.5, 0.75);
    for (const [i, d] of [7, 9, 11, 14].entries())
      k.bell(k.note(d) * 2, {
        at: 0.56 + i * 0.07,
        level: 0.4,
        release: 1.5,
        echo: 0.4,
        pan: (i - 1.5) * 0.4,
      });
  },
};

/** Name used for trims, rate limits and render scenarios. */
export function soundId(e: GameEvent): string {
  switch (e.type) {
    case 'tetherRelease':
      return `${e.type}-${e.quality}`;
    case 'ringPass':
      return e.clean ? 'ringPass-clean' : 'ringPass';
    case 'pickup':
      return `${e.type}-${e.kind}`;
    case 'damage':
    case 'death':
      return `${e.type}-${e.cause}`;
    case 'arrive':
      return e.towed ? 'arrive-towed' : 'arrive';
    default:
      return e.type;
  }
}

/** The event as the player should hear it: a perfect release that gained next to nothing sounds like an ok one. */
export function heard(e: GameEvent): GameEvent {
  const hollow = e.type === 'tetherRelease' && e.quality === 'perfect' && e.dw < TUNING.fanfareGain;
  return hollow ? { ...e, quality: 'ok' } : e;
}

export class Sfx {
  private readonly last = new Map<string, number>();
  private streak = 0;
  private lastPickup = Number.NEGATIVE_INFINITY;
  private scoops = 0;

  constructor(
    private readonly synth: Synth,
    private readonly bus: Bus,
    private readonly mood: () => Mood,
  ) {}

  /** Returns true if the event made a sound. */
  event(e: GameEvent, now: number): boolean {
    const recipe = EVENT_SOUNDS[e.type] as Recipe<GameEvent> | null;
    if (!recipe || !this.ready(e.type, now)) return false;
    let streak = 0;
    if (e.type === 'pickup') {
      // The sim's own chain count wins: its window runs in sim time, which is not real time.
      const { combo } = e as { combo?: number };
      const quick = now - this.lastPickup < TUNING.streakSeconds;
      const next = combo ? combo - 1 : quick ? this.streak + 1 : 0;
      this.streak = Math.min(next, TUNING.streakSteps);
      this.lastPickup = now;
      streak = this.streak;
    } else if (e.type === 'scoop') streak = this.scoops++;
    recipe(this.kit(soundId(e), now, PRIORITY[e.type] ?? TUNING.priority.normal), e, { streak });
    return true;
  }

  ui(name: UiSound, now: number): void {
    if (this.ready(name, now)) UI_SOUNDS[name](this.kit(name, now, TUNING.priority.normal));
  }

  /**
   * One lamp passed on the way into a ring: a short dry click. It climbs with `step`, 0 for the first one, and
   * comes from `side`, -1 left to 1 right.
   */
  lamp(now: number, step: number, side: number): void {
    const k = this.kit('lamp', now, TUNING.priority.normal);
    const f = k.pent(step) * 2;
    const dry = { dur: 0.012, release: 0.07, verb: 0, pan: side };
    k.osc('triangle', f, { ...dry, attack: 0.001 });
    k.bell(f * 2, { ...dry, attack: 0.001, ratio: 1.41, index: 1.6, level: 0.5, tuned: false });
  }

  /** `strength` 0..1. Two soft beats, called by the danger layer. */
  heartbeat(now: number, strength: number): void {
    const k = this.kit('heartbeat', now, TUNING.priority.normal);
    k.thump(82, 44, 0.22, { level: strength });
    k.thump(70, 38, 0.26, { at: 0.17, level: strength * 0.7 });
  }
  /** One click of the winch. */
  ratchet(now: number): void {
    const k = this.kit('ratchet', now, TUNING.priority.quiet);
    k.bell(900, {
      ratio: 1.41,
      index: 0.9,
      level: 0.6,
      dur: 0.008,
      release: 0.045,
      tuned: false,
      verb: 0.1,
    });
  }
  /** "Let go soon": sits above the hum's strong overtones, climbs over an octave and grows as `alarm` goes from 0 to 1. */
  overheatTick(now: number, alarm: number): void {
    const k = this.kit('overheatTick', now, TUNING.priority.loud);
    k.osc('triangle', 1650 * 2 ** (1.3 * alarm), {
      level: 0.45 + 0.55 * alarm,
      dur: 0.018,
      release: 0.05,
      filter: { type: 'lowpass', from: 6000 },
      verb: 0.12,
    });
  }
  medal(medal: Exclude<Medal, 0>, now: number): void {
    MEDALS[medal](this.kit(`medal-${medal}`, now, TUNING.priority.critical));
  }

  private kit(id: string, now: number, priority: number): Kit {
    const at = now + TUNING.leadIn;
    return new Kit(this.synth, this.bus, at, TRIM[id] ?? TUNING.defaultTrim, priority, this.mood());
  }
  private ready(name: string, now: number): boolean {
    const gap = TUNING.minGap[name] ?? TUNING.defaultGap;
    if (now - (this.last.get(name) ?? Number.NEGATIVE_INFINITY) < gap) return false;
    this.last.set(name, now);
    return true;
  }
}
