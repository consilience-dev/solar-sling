import { AudioEngine } from '@/audio/engine';
import { Bus, midiToHz, type VoiceSpec } from '@/audio/synth';
import type { HoldPicture, Stage } from '../view/picture';
import { STAGES } from '../view/picture';

export interface SoundFrame {
  w: number;
  hold: HoldPicture | null;
  isFlying: boolean;
}

const TUNING = {
  volumes: { master: 0.9, music: 0.5, sfx: 1 },
  tickMs: 40,
  priority: 8,
  /** The tone of the line: notes at the start of white, gold and red, and at the snap. */
  notes: [50, 57, 62, 69],
  /** Loudness and brightness of that tone in each stage. */
  tone: {
    level: { white: 0.1, gold: 0.14, red: 0.19 },
    cutoff: { white: 500, gold: 1100, red: 2600 },
    slew: 0.03,
    fade: 0.05,
  },
  /** Red shudders: how fast at its start and at the snap, per second, and how deep. */
  shudder: { from: 7, to: 20, depth: 0.5 },
  /** Seconds between two ticks at the grab, at the start of red and just before the snap. */
  ticks: { white: 0.35, red: 0.2, last: 0.06 },
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Where the line is in its life: the stage it is in, and how far through that. */
function progress(hold: HoldPicture): { index: number; within: number } {
  const ends = [0, ...hold.ends, 1];
  const index = STAGES.indexOf(hold.stage);
  const from = ends[index]!;
  const within = (hold.tension - from) / (ends[index + 1]! - from);
  return { index, within: Math.min(1, Math.max(0, within)) };
}

/** Pitch of the line's tone, as a MIDI note. It only ever climbs during a hold. */
export function toneNote(hold: HoldPicture): number {
  const { index, within } = progress(hold);
  return lerp(TUNING.notes[index]!, TUNING.notes[index + 1]!, within);
}
/** Seconds to the next tick. They close up through red. */
export function tickGap(hold: HoldPicture): number {
  const { white, red, last } = TUNING.ticks;
  const start = hold.ends[1];
  if (hold.tension < start) return lerp(white, red, hold.tension / start);
  return lerp(red, last, (hold.tension - start) / (1 - start));
}

type Tone = Partial<VoiceSpec> & { at?: number; attack?: number; release?: number };

/**
 * The prototype's sounds on the game's synth, with the game's own music under them. Starts with the first
 * click or key, because browsers allow no sound before that, and stays silent where there is none to be had.
 */
export class Sound {
  private ctx: AudioContext | null = null;
  private engine: AudioEngine | null = null;
  private bus: Bus | null = null;
  private tone: { osc: OscillatorNode[]; filter: BiquadFilterNode; gain: GainNode } | null = null;
  private nextTick = 0;
  private isHeld = false;
  private isFrozen = false;

  start(): void {
    if (this.ctx || typeof AudioContext === 'undefined') {
      this.wake();
      return;
    }
    try {
      const ctx = new AudioContext({ latencyHint: 'interactive' });
      const engine = new AudioEngine(ctx);
      engine.setVolumes(TUNING.volumes);
      engine.setRegion('localArm');
      engine.setSeed(1);
      engine.setMode('transit');
      this.ctx = ctx;
      this.engine = engine;
      this.bus = new Bus(ctx, engine.synth.root);
      this.tone = this.makeTone(ctx, this.bus);
      setInterval(() => {
        if (ctx.state === 'running') engine.tick();
      }, TUNING.tickMs);
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) void ctx.suspend().catch(() => {});
        else this.wake();
      });
    } catch (e) {
      // Playing without sound is better than not playing.
      console.warn('sound is off', e);
      this.ctx = null;
    }
    this.wake();
  }

  /** The browser is still holding the sound back. */
  get isMuted(): boolean {
    return this.ctx?.state === 'suspended';
  }

  /** Called on every press: a browser that held the sound back lets it start now. */
  wake(): void {
    if (this.ctx?.state === 'suspended' && !document.hidden) void this.ctx.resume().catch(() => {});
  }

  private makeTone(ctx: AudioContext, bus: Bus) {
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.connect(gain).connect(bus.dry);
    gain.connect(bus.verb);
    const osc = [-6, 6].map((cents) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.detune.value = cents;
      o.connect(filter);
      o.start();
      return o;
    });
    return { osc, filter, gain };
  }

  private play(src: VoiceSpec['src'], dur: number, level: number, o: Tone = {}): void {
    const { ctx, engine, bus } = this;
    if (!ctx || !engine || !bus || ctx.state !== 'running') return;
    const { at = 0, attack = 0.004, release = 0.2, ...rest } = o;
    const env = { attack, decay: Math.max(dur, 0.06), sustain: 0.7, release };
    engine.synth.play(
      { src, dur, level, env, ...rest },
      ctx.currentTime + at,
      bus,
      TUNING.priority,
    );
  }
  private note(midi: number, dur: number, level: number, o: Tone = {}): void {
    this.play({ kind: 'osc', type: 'triangle', freqs: [midiToHz(midi)], spread: 6 }, dur, level, {
      verb: 0.3,
      ...o,
    });
  }
  private bell(midi: number, level: number, o: Tone = {}): void {
    const freq = midiToHz(midi);
    const src = { kind: 'fm', freq, ratio: 3, index: 1.3, indexEnd: 0.03, indexTime: 0.2 } as const;
    this.play(src, 0.05, level, { release: 0.6, verb: 0.35, ...o });
  }
  private air(from: number, to: number, seconds: number, level: number, o: Tone = {}): void {
    this.play({ kind: 'noise', color: 'pink' }, seconds * 0.5, level, {
      attack: seconds * 0.12,
      release: seconds * 0.6,
      filter: { type: 'bandpass', from, to, time: seconds, q: 1.2 },
      verb: 0.3,
      ...o,
    });
  }
  private thump(from: number, to: number, seconds: number, level: number): void {
    this.play({ kind: 'osc', type: 'sine', freqs: [from] }, seconds * 0.3, level, {
      glide: [{ at: seconds * 0.5, ratio: to / from }],
      release: seconds,
    });
  }

  freeze(isFrozen: boolean): void {
    this.isFrozen = isFrozen;
  }
  grab(): void {
    this.thump(240, 90, 0.14, 0.4);
    this.bell(74, 0.12);
  }
  stage(stage: Stage): void {
    if (stage === 'gold') this.bell(76, 0.22);
    else if (stage === 'red') {
      this.bell(81, 0.28);
      this.bell(88, 0.16, { at: 0.06 });
    }
  }
  max(): void {
    this.bell(93, 0.2);
  }
  /** Grows with the rapidity gained, never with the percentage. */
  release(strength: number, isMax: boolean): void {
    if (strength <= 0) {
      this.air(500, 250, 0.18, 0.15);
      return;
    }
    const s = Math.min(1.6, strength);
    this.air(350, 1800 + 2600 * s, 0.3 + 0.45 * s, 0.35 + 0.55 * s);
    this.thump(70 + 90 * s, 34, 0.25 + 0.3 * s, 0.3 + 0.35 * s);
    if (!isMax) return;
    for (const [i, midi] of [74, 78, 81, 86].entries())
      this.note(midi, 0.12, 0.2, { at: 0.03 + i * 0.05, release: 0.5 });
  }
  snap(): void {
    this.play({ kind: 'noise', color: 'white' }, 0.02, 0.8, {
      release: 0.12,
      filter: { type: 'highpass', from: 1800 },
      verb: 0.4,
    });
    this.note(69, 0.1, 0.35, { glide: [{ at: 0.5, ratio: 0.25, ramp: 0.5 }], release: 0.5 });
    this.thump(150, 40, 0.3, 0.5);
  }
  hit(): void {
    this.thump(120, 30, 0.45, 0.9);
    this.air(1400, 180, 0.4, 0.8);
    this.note(46, 0.12, 0.3, { at: 0.05 });
    this.note(45, 0.2, 0.3, { at: 0.18 });
  }
  pickup(kind: 'fuel' | 'boost'): void {
    if (kind === 'fuel') this.bell(79 + Math.min(7, this.run++ * 2), 0.18, { release: 0.3 });
    else {
      this.bell(81, 0.24);
      this.bell(88, 0.24, { at: 0.07 });
    }
  }
  /** Drops in a row climb. */
  private run = 0;
  boost(): void {
    this.air(250, 2600, 0.45, 0.65);
    this.thump(110, 220, 0.2, 0.35);
  }
  /** The big moment: a rising chord, higher for every rung. */
  rung(index: number): void {
    const { ctx, engine } = this;
    if (ctx && engine) engine.duckBus.dip(0.25, ctx.currentTime, 0.9, 0.6);
    const root = 62 + 2 * index;
    for (const [i, step] of [0, 7, 12, 16, 19, 24].entries())
      this.note(root + step, i === 5 ? 0.7 : 0.16, 0.26, {
        at: i * 0.085,
        release: 0.9,
        verb: 0.5,
      });
    this.thump(80, 36, 0.7, 0.6);
    this.air(500, 6000, 1, 0.35);
  }
  stars(count: number): void {
    for (let i = 0; i < count; i++) this.bell(79 + 5 * i, 0.28, { at: 0.12 + 0.22 * i });
    if (count === 0) this.note(57, 0.2, 0.2);
  }
  dead(): void {
    this.thump(140, 24, 1.1, 1);
    this.air(2400, 80, 1.3, 0.9);
    for (const [i, midi] of [62, 57, 53, 50].entries())
      this.note(midi, 0.25, 0.25, { at: 0.3 + i * 0.24, release: 0.7 });
  }

  /** Follows the line every frame: its tone climbs, and ticks count down to the snap. */
  frame({ w, hold, isFlying }: SoundFrame): void {
    const { ctx, engine, tone } = this;
    if (!ctx || !engine || !tone || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    engine.setParams({
      beta: Math.tanh(w),
      w,
      tetherOmega: 0,
      tetherHeat: 0,
      heat: 0,
      danger: 0,
      hunger: 0,
      dwPreview: 0,
    });
    if (!hold || !isFlying || this.isFrozen) {
      tone.gain.gain.setTargetAtTime(0, now, TUNING.tone.fade);
      if (!hold) this.isHeld = false;
      return;
    }
    if (!this.isHeld) {
      this.isHeld = true;
      this.nextTick = now;
      this.run = 0;
    }
    const { level, cutoff, slew } = TUNING.tone;
    const freq = midiToHz(toneNote(hold));
    for (const o of tone.osc) o.frequency.setTargetAtTime(freq, now, slew);
    tone.filter.frequency.setTargetAtTime(cutoff[hold.stage], now, slew * 3);
    let loud = level[hold.stage];
    if (hold.stage === 'red') {
      const { from, to, depth } = TUNING.shudder;
      const rate = lerp(from, to, progress(hold).within);
      loud *= 1 - depth * (0.5 + 0.5 * Math.sin(now * rate * 2 * Math.PI));
    }
    tone.gain.gain.setTargetAtTime(loud, now, slew / 2);
    if (now >= this.nextTick) {
      this.nextTick = now + tickGap(hold);
      this.play({ kind: 'noise', color: 'white' }, 0.004, hold.stage === 'red' ? 0.5 : 0.3, {
        release: 0.03,
        filter: { type: 'bandpass', from: hold.stage === 'red' ? 3400 : 2300, q: 5 },
      });
    }
  }
}
