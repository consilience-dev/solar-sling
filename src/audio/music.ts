/** Plays composed bars: look-ahead scheduling, layer mixing and bar-aligned cross-fades. */
import type { RegionId } from '@/contracts/galaxy';
import type { GameMode } from '@/contracts/view';
import { clamp } from '@/core/dmath';
import {
  ARRANGEMENTS,
  BEATS_PER_BAR,
  composeBar,
  type Drum,
  intensity,
  LAYER_IDS,
  type LayerId,
  layerGain,
  MOODS,
  type Mood,
  type MusicMode,
  type Note,
  type SongKey,
  tempo,
} from './compose';
import { Bus, midiToHz, type Synth, type VoiceSpec } from './synth';

const TUNING = {
  lookAhead: 0.18,
  startDelay: 0.08,
  /** Further behind than this (a stalled tab) and the song restarts its bar instead of catching up. */
  maxLag: 0.4,
  layerSlew: 0.9,
  /** Layers quieter than this are not scheduled at all, which frees their voices. */
  silent: 0.02,
  stopFade: 1.2,
  echoBeats: 0.75,
  echoSlew: 0.1,
  /** Largest tempo change from one bar to the next, so speeding up feels like a push, not a jump. */
  tempoStep: 0.05,
  /** Bright, blue-shifted pads at speed: cutoff multiplier at full intensity. */
  padOpen: 1.6,
  level: { pad: 0.17, bass: 0.23, arp: 0.24, lead: 0.13, perc: 0.36 } satisfies Record<
    LayerId,
    number
  >,
  priority: { pad: 3, bass: 3, arp: 1, lead: 4, perc: 1 } satisfies Record<LayerId, number>,
};

interface Deck {
  song: SongKey;
  bus: Bus;
  layers: Record<LayerId, Bus>;
  bar: number;
  nextBarAt: number;
  queue: Array<{ at: number; beat: number; note: Note }>;
  /** Seconds per beat; only changes on bar lines. */
  beat: number;
  /** Set once the next song has taken over: only the pad plays until the fade ends. */
  endsAt: number | null;
}

const sameSong = (a: SongKey | null, b: SongKey | null) =>
  a?.mode === b?.mode && a?.region === b?.region && a?.seed === b?.seed;

export class Music {
  private mode: MusicMode | null = null;
  private region: RegionId = 'localArm';
  private seed = 1;
  private lost = false;
  private decks: Deck[] = [];
  private w = 0;
  private danger = 0;
  private pace = 1;

  constructor(
    private readonly synth: Synth,
    private readonly out: Bus,
  ) {}

  setMode(mode: GameMode): void {
    this.mode = mode === 'boot' ? null : mode;
    if (mode === 'title' || mode === 'map') this.lost = false;
  }
  setRegion(region: RegionId): void {
    this.region = region;
  }
  setSeed(seed: number): void {
    this.seed = seed;
  }
  /** After a death the ending is wistful instead of the diner band. */
  setLost(): void {
    this.lost = true;
  }
  setDrive(w: number, danger: number, pace: number): void {
    this.pace = pace;
    this.w = w;
    this.danger = danger;
  }

  /** The song that should be playing, which may still be waiting for the bar line. */
  wanted(): SongKey | null {
    const { mode, seed } = this;
    if (!mode) return null;
    if (mode === 'title') return { mode, seed, region: 'localArm' };
    if (mode === 'finale') return { mode, seed, region: 'sgrA' };
    if (mode === 'ending')
      return this.lost
        ? { mode: 'map', seed, region: this.region }
        : { mode, seed, region: 'sgrA' };
    return { mode, seed, region: this.region };
  }

  /** The deck in charge, if any. */
  private get current(): Deck | null {
    const last = this.decks[this.decks.length - 1];
    return last && last.endsAt === null ? last : null;
  }

  /** Harmony that sound effects should agree with right now. */
  get mood(): Mood {
    return MOODS[this.current?.song.region ?? this.region];
  }
  /** Tempo of the current bar. */
  get bpm(): number {
    return this.current ? 60 / this.current.beat : 0;
  }
  get playing(): SongKey | null {
    return this.current?.song ?? null;
  }

  private beatSeconds(mode: MusicMode): number {
    return 60 / tempo(mode, this.pace);
  }

  tick(now: number): void {
    this.decks = this.decks.filter((d) => {
      if (d.endsAt === null || d.endsAt > now - TUNING.stopFade) return true;
      for (const layer of LAYER_IDS) d.layers[layer].dispose();
      d.bus.dispose();
      return false;
    });
    const horizon = now + TUNING.lookAhead;
    const deck = this.current;
    if (!deck) this.start(this.wanted(), now + TUNING.startDelay, 0);
    else {
      if (deck.nextBarAt < now - TUNING.maxLag) {
        deck.nextBarAt = now + TUNING.startDelay;
        deck.queue = [];
      }
      const wanted = this.wanted();
      if (deck.nextBarAt < horizon && !sameSong(deck.song, wanted)) {
        const fade = this.beatSeconds(wanted?.mode ?? deck.song.mode) * BEATS_PER_BAR;
        deck.endsAt = deck.nextBarAt + fade;
        deck.bus.fade(ARRANGEMENTS[deck.song.mode].trim, 0, deck.nextBarAt, fade);
        this.start(wanted, deck.nextBarAt, fade / 2);
      }
    }
    for (const d of this.decks) this.run(d, now, horizon);
  }

  private start(song: SongKey | null, at: number, fade: number): void {
    if (!song) return;
    const bus = new Bus(this.synth.ctx, this.out, 0);
    const level = this.level(song);
    const layers = {} as Record<LayerId, Bus>;
    for (const id of LAYER_IDS)
      layers[id] = new Bus(this.synth.ctx, bus, layerGain(id, level) * TUNING.level[id]);
    bus.fade(0, ARRANGEMENTS[song.mode].trim, at, fade || TUNING.startDelay);
    const beat = this.beatSeconds(song.mode);
    this.synth.setEchoTime(beat * TUNING.echoBeats, at, TUNING.echoSlew);
    this.decks.push({ song, beat, bus, layers, bar: 0, nextBarAt: at, queue: [], endsAt: null });
  }

  private level(song: SongKey): number {
    return intensity(song.mode, this.w, this.danger, this.pace);
  }

  private retime(deck: Deck): void {
    if (deck.endsAt !== null) return;
    const ratio = this.beatSeconds(deck.song.mode) / deck.beat;
    if (Math.abs(ratio - 1) < 1e-3) return;
    deck.beat *= clamp(ratio, 1 - TUNING.tempoStep, 1 + TUNING.tempoStep);
    this.synth.setEchoTime(deck.beat * TUNING.echoBeats, deck.nextBarAt, TUNING.echoSlew);
  }

  private run(deck: Deck, now: number, horizon: number): void {
    const { song } = deck;
    const level = this.level(song);
    for (const id of LAYER_IDS)
      deck.layers[id].setLevel(layerGain(id, level) * TUNING.level[id], now, TUNING.layerSlew);

    while (deck.nextBarAt < (deck.endsAt ?? Number.POSITIVE_INFINITY) && deck.nextBarAt < horizon) {
      this.retime(deck);
      for (const note of composeBar(song, deck.bar)) {
        if (deck.endsAt !== null && note.layer !== 'pad') continue;
        if (layerGain(note.layer, level) < TUNING.silent) continue;
        deck.queue.push({ at: deck.nextBarAt + note.beat * deck.beat, beat: deck.beat, note });
      }
      deck.bar++;
      deck.nextBarAt += BEATS_PER_BAR * deck.beat;
    }
    while (deck.queue[0] && deck.queue[0].at < horizon) {
      const { at, beat, note } = deck.queue.shift()!;
      const voice = note.drum
        ? drumVoice(note.drum, note.velocity)
        : noteVoice(note, beat, MOODS[song.region], level);
      this.synth.play(voice, at, deck.layers[note.layer], TUNING.priority[note.layer]);
    }
  }
}

function noteVoice(note: Note, beat: number, mood: Mood, level: number): VoiceSpec {
  const dur = note.beats * beat;
  const freq = midiToHz(note.midi[0]!);
  switch (note.layer) {
    case 'pad': {
      const open = mood.brightness * (1 + (TUNING.padOpen - 1) * level);
      return {
        src: {
          kind: 'osc',
          type: 'sawtooth',
          freqs: note.midi.map(midiToHz),
          spread: 14,
          wide: 0.7,
        },
        dur,
        env: { attack: Math.min(0.7, dur / 3), decay: 1, sustain: 0.85, release: 1.1 },
        level: note.velocity,
        filter: { type: 'lowpass', from: open * 0.45, to: open, time: dur * 0.6 },
        verb: 0.5,
        tuned: true,
        cost: 2,
      };
    }
    case 'bass':
      return {
        src: { kind: 'osc', type: mood.oompah ? 'triangle' : 'sawtooth', freqs: [freq], spread: 5 },
        dur,
        env: { attack: 0.012, decay: 0.35, sustain: 0.6, release: 0.12 },
        level: note.velocity,
        filter: { type: 'lowpass', from: 700, to: 240, time: 0.25 },
        tuned: true,
      };
    case 'lead':
      return {
        src: { kind: 'osc', type: 'triangle', freqs: [freq] },
        dur: dur * 0.94,
        env: { attack: 0.09, decay: 0.5, sustain: 0.8, release: 0.35 },
        level: note.velocity,
        // Scoop up into the first note, then slide between the rest: a theremin has no frets.
        glide: [
          { at: 0.001, ratio: 0.944 },
          { at: 0.1, ratio: 1 },
          ...(note.slides ?? []).map((s) => ({
            at: (s.beat - note.beat) * beat + 0.03,
            ratio: midiToHz(s.midi) / freq,
            ramp: 0.09,
          })),
        ],
        vibrato: { rate: 5.4, cents: 22, delay: 0.25 },
        filter: { type: 'lowpass', from: 2600 },
        verb: 0.45,
        echo: 0.3,
        tuned: true,
      };
    default:
      return {
        src: { kind: 'fm', freq, ratio: 3, index: 1.1, indexEnd: 0.05, indexTime: 0.18 },
        dur: 0.05,
        env: { attack: 0.003, decay: 0.4, sustain: 0.7, release: 0.9 },
        level: note.velocity,
        pan: ((note.midi[0]! % 7) - 3) * 0.16,
        verb: 0.3,
        echo: 0.32,
        tuned: true,
      };
  }
}

export function drumVoice(drum: Drum, velocity: number): VoiceSpec {
  const hit = (release: number) => ({ attack: 0.002, decay: 0.05, sustain: 0.9, release });
  switch (drum) {
    case 'kick':
      return {
        src: { kind: 'osc', type: 'sine', freqs: [150] },
        glide: [{ at: 0.07, ratio: 0.33 }],
        dur: 0.05,
        env: hit(0.3),
        level: velocity,
      };
    case 'tom':
      return {
        src: { kind: 'osc', type: 'sine', freqs: [130] },
        glide: [{ at: 0.18, ratio: 0.55 }],
        dur: 0.05,
        env: hit(0.5),
        level: velocity * 0.7,
        verb: 0.35,
      };
    case 'snare':
      return {
        src: { kind: 'noise', color: 'pink' },
        dur: 0.02,
        env: hit(0.22),
        level: velocity * 0.8,
        filter: { type: 'bandpass', from: 1500, q: 0.7 },
        verb: 0.2,
      };
    case 'shaker':
      return {
        src: { kind: 'noise', color: 'white' },
        dur: 0.03,
        env: { attack: 0.015, decay: 0.05, sustain: 0.6, release: 0.08 },
        level: velocity * 0.32,
        filter: { type: 'highpass', from: 6000 },
        pan: 0.25,
      };
    case 'tick':
      return {
        src: { kind: 'fm', freq: 1250, ratio: 1.41, index: 0.8, indexEnd: 0, indexTime: 0.03 },
        dur: 0.01,
        env: hit(0.07),
        level: velocity * 0.22,
        pan: -0.3,
        echo: 0.2,
      };
  }
}
