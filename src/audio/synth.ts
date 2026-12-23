/**
 * The in-house synth: one voice recipe (`VoiceSpec`), a capped voice pool, buses with
 * post-fader effect sends, a feedback-delay-network reverb and a ping-pong echo.
 * Works on any BaseAudioContext, so the live game and the offline renderer share it.
 */
import { makeRng } from '@/core/prng';

const TUNING = {
  /** Total voices, of which `LAYER_VOICES` are the always-running continuous layers. */
  maxVoices: 24,
  layerVoices: 3,
  stealFade: 0.006,
  stealTail: 0.04,
  /** Release tail is this many time constants long, so the cut at its end is inaudible. */
  releaseConstants: 7,
  noiseSeconds: 3,
  noiseSeed: 0x51a6,
  cracklesPerSecond: 38,
  minFreq: 16,
  busSlew: 0.02,
  reverb: {
    delays: [0.0297, 0.0371, 0.0411, 0.0437, 0.0533, 0.0617, 0.0719, 0.0797],
    seconds: 2.8,
    damping: 4200,
    lowCut: 160,
    preDelay: 0.018,
    wet: 0.5,
  },
  echo: { seconds: 0.375, max: 1.5, feedback: 0.36, damping: 2600, lowCut: 250, toReverb: 0.3 },
};

export const LAYER_VOICES = TUNING.layerVoices;
export const ONE_SHOT_VOICES = TUNING.maxVoices - TUNING.layerVoices;
/** Biquad Q is in dB for low and high pass; this one is maximally flat (no resonant peak). */
export const FLAT_Q = -3.01;

export const midiToHz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

export interface Envelope {
  attack: number;
  decay: number;
  /** 0..1 of the peak. */
  sustain: number;
  release: number;
}

export type Source =
  /** One or two detuned oscillators per frequency, all through one filter and amplifier. */
  | { kind: 'osc'; type: OscillatorType; freqs: number[]; spread?: number; wide?: number }
  /** Sine carrier with one sine modulator. `index` decays to `indexEnd` over `indexTime`. */
  | { kind: 'fm'; freq: number; ratio: number; index: number; indexEnd: number; indexTime: number }
  | { kind: 'noise'; color: NoiseColor };
export type NoiseColor = 'white' | 'pink';

export interface VoiceSpec {
  src: Source;
  /** Seconds from attack start to release start. */
  dur: number;
  env: Envelope;
  level: number;
  /** Pitch multipliers over time. `ramp` seconds are spent gliding there, ending at `at`. */
  glide?: Array<{ at: number; ratio: number; ramp?: number }>;
  vibrato?: { rate: number; cents: number; delay: number };
  /** Amplitude wobble. */
  tremolo?: { rate: number; depth: number };
  filter?: { type: BiquadFilterType; from: number; to?: number; time?: number; q?: number };
  pan?: number;
  /** Effect sends, 0..1. */
  verb?: number;
  echo?: number;
  /** Follows the music's blue-shift detune, so it stays in tune with it. */
  tuned?: boolean;
  /** Pool slots used; a big pad counts double. */
  cost?: number;
}

const ramp = (param: AudioParam, value: number, at: number, tau: number): void => {
  param.setTargetAtTime(value, at, tau);
};

/** Dry signal plus two sends that all follow the same fader. */
export class Bus {
  readonly dry: GainNode;
  readonly verb: GainNode;
  readonly echo: GainNode;
  private level: number;

  constructor(
    ctx: BaseAudioContext,
    to: { dry: AudioNode; verb: AudioNode; echo: AudioNode },
    level = 1,
  ) {
    this.level = level;
    const make = (dest: AudioNode) => {
      const g = ctx.createGain();
      g.gain.value = level;
      g.connect(dest);
      return g;
    };
    this.dry = make(to.dry);
    this.verb = make(to.verb);
    this.echo = make(to.echo);
  }

  /** Eases to `level`; does nothing when it is already heading there. */
  setLevel(level: number, at: number, tau = TUNING.busSlew): void {
    if (Math.abs(level - this.level) < 1e-3 && (level !== 0 || this.level === 0)) return;
    this.level = level;
    for (const g of [this.dry, this.verb, this.echo]) ramp(g.gain, level, at, tau);
  }

  /** Dips to `depth` of the level and recovers. */
  dip(depth: number, at: number, hold: number, recover: number): void {
    for (const g of [this.dry, this.verb, this.echo]) {
      g.gain.cancelScheduledValues(at);
      ramp(g.gain, this.level * depth, at, TUNING.busSlew);
      ramp(g.gain, this.level, at + hold, recover);
    }
  }

  fade(from: number, to: number, at: number, seconds: number): void {
    this.level = to;
    for (const g of [this.dry, this.verb, this.echo]) {
      g.gain.setValueAtTime(from, at);
      g.gain.linearRampToValueAtTime(to, at + seconds);
    }
  }

  dispose(): void {
    for (const g of [this.dry, this.verb, this.echo]) g.disconnect();
  }
}

interface Slot {
  start: number;
  end: number;
  priority: number;
  cost: number;
  kill: (at: number) => void;
}

/** Hard cap on sounding voices. Low priority loses first, then whichever ends soonest. */
export class VoicePool {
  private slots: Slot[] = [];
  /** Highest load seen, for the offline report. */
  peak = 0;
  dropped = 0;

  constructor(readonly capacity: number) {}

  /** Makes room and returns true, or returns false when everything playing matters more. */
  reserve(start: number, cost: number, priority: number): boolean {
    this.slots = this.slots.filter((s) => s.end > start);
    while (this.load() + cost > this.capacity) {
      let victim: Slot | undefined;
      for (const s of this.slots) {
        if (
          !victim ||
          s.priority < victim.priority ||
          (s.priority === victim.priority && s.end < victim.end)
        )
          victim = s;
      }
      if (!victim || victim.priority > priority) {
        this.dropped++;
        return false;
      }
      victim.kill(start);
      this.slots.splice(this.slots.indexOf(victim), 1);
    }
    return true;
  }

  add(slot: Slot): void {
    this.slots.push(slot);
    this.peak = Math.max(this.peak, this.load());
  }

  load(): number {
    let n = 0;
    for (const s of this.slots) n += s.cost;
    return n;
  }
}

function noiseBuffer(ctx: BaseAudioContext, color: NoiseColor | 'crackle'): AudioBuffer {
  const n = Math.floor(ctx.sampleRate * TUNING.noiseSeconds);
  const buffer = ctx.createBuffer(1, n, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  const rng = makeRng(TUNING.noiseSeed).fork(color);
  if (color === 'crackle') {
    const pops = TUNING.cracklesPerSecond * TUNING.noiseSeconds;
    for (let p = 0; p < pops; p++) {
      const at = rng.int(0, n - 1);
      const size = rng.range(0.15, 1) ** 2;
      const length = rng.int(30, 220);
      for (let i = 0; i < length; i++)
        data[(at + i) % n]! += size * Math.exp((-5 * i) / length) * rng.range(-1, 1);
    }
    return buffer;
  }
  // Pink: Paul Kellet's three-pole approximation.
  let a = 0;
  let b = 0;
  let c = 0;
  for (let i = 0; i < n; i++) {
    const white = rng.range(-1, 1);
    if (color === 'white') {
      data[i] = white * 0.6;
      continue;
    }
    a = 0.99765 * a + white * 0.099046;
    b = 0.963 * b + white * 0.2965164;
    c = 0.57 * c + white * 1.0526913;
    data[i] = (a + b + c + white * 0.1848) * 0.2;
  }
  // Blend the end into the start so loops do not click.
  const seam = Math.floor(ctx.sampleRate * 0.02);
  for (let i = 0; i < seam; i++) {
    const k = i / seam;
    data[n - seam + i] = data[n - seam + i]! * (1 - k) + data[0]! * k;
  }
  return buffer;
}

function biquad(ctx: BaseAudioContext, type: BiquadFilterType, freq: number, q: number) {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  return f;
}

/** Eight delay lines mixed by a Householder matrix. Loop gain is below 1, so it always decays. */
function createReverb(ctx: BaseAudioContext, out: AudioNode): AudioNode {
  const t = TUNING.reverb;
  const input = biquad(ctx, 'highpass', t.lowCut, FLAT_Q);
  input.channelCount = 1;
  input.channelCountMode = 'explicit';
  const pre = ctx.createDelay(1);
  pre.delayTime.value = t.preDelay;
  input.connect(pre);
  const mix = ctx.createGain();
  mix.gain.value = -2 / t.delays.length;
  const merge = ctx.createChannelMerger(2);
  const wet = ctx.createGain();
  wet.gain.value = t.wet;
  t.delays.forEach((seconds, i) => {
    const line = ctx.createDelay(1);
    line.delayTime.value = seconds;
    const damp = biquad(ctx, 'lowpass', t.damping, FLAT_Q);
    const loop = ctx.createGain();
    loop.gain.value = 10 ** ((-3 * seconds) / t.seconds);
    const feed = ctx.createGain();
    feed.gain.value = i % 4 < 2 ? 0.5 : -0.5;
    pre.connect(feed).connect(line).connect(damp).connect(loop);
    loop.connect(line);
    loop.connect(mix);
    mix.connect(line);
    loop.connect(merge, 0, i % 2);
  });
  merge.connect(wet).connect(out);
  return input;
}

function createEcho(ctx: BaseAudioContext, out: AudioNode, verb: AudioNode) {
  const t = TUNING.echo;
  const input = biquad(ctx, 'highpass', t.lowCut, FLAT_Q);
  const left = ctx.createDelay(t.max);
  const right = ctx.createDelay(t.max);
  const damp = biquad(ctx, 'lowpass', t.damping, FLAT_Q);
  const feedback = ctx.createGain();
  feedback.gain.value = t.feedback;
  const merge = ctx.createChannelMerger(2);
  const toVerb = ctx.createGain();
  toVerb.gain.value = t.toReverb;
  const mono = ctx.createGain();
  mono.channelCount = 1;
  mono.channelCountMode = 'explicit';
  input.connect(mono).connect(left).connect(right).connect(damp).connect(feedback).connect(left);
  left.connect(merge, 0, 0);
  right.connect(merge, 0, 1);
  merge.connect(out);
  merge.connect(toVerb).connect(verb);
  const setTime = (seconds: number, at: number, tau: number) => {
    for (const d of [left, right]) ramp(d.delayTime, Math.min(seconds, t.max), at, tau);
  };
  left.delayTime.value = t.seconds;
  right.delayTime.value = t.seconds;
  return { input, setTime };
}

export class Synth {
  readonly pool = new VoicePool(ONE_SHOT_VOICES);
  /** Where top-level buses connect. */
  readonly root: { dry: AudioNode; verb: AudioNode; echo: AudioNode };
  readonly setEchoTime: (seconds: number, at: number, tau: number) => void;
  /** Shared detune in cents for everything `tuned`. */
  readonly tune: ConstantSourceNode;
  private readonly noises: Record<NoiseColor | 'crackle', AudioBuffer>;
  private readonly rng = makeRng(TUNING.noiseSeed);

  constructor(
    readonly ctx: BaseAudioContext,
    out: AudioNode,
  ) {
    const verb = createReverb(ctx, out);
    const echo = createEcho(ctx, out, verb);
    this.root = { dry: out, verb, echo: echo.input };
    this.setEchoTime = echo.setTime;
    this.tune = ctx.createConstantSource();
    this.tune.offset.value = 0;
    this.tune.start();
    this.noises = {
      white: noiseBuffer(ctx, 'white'),
      pink: noiseBuffer(ctx, 'pink'),
      crackle: noiseBuffer(ctx, 'crackle'),
    };
  }

  /** An endless noise source for the continuous layers. Not pooled. */
  noiseLoop(color: NoiseColor | 'crackle'): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noises[color];
    src.loop = true;
    src.start();
    return src;
  }

  /** Schedules one self-cleaning voice. Returns false if the pool refused it. */
  play(spec: VoiceSpec, time: number, bus: Bus, priority: number): boolean {
    const { ctx } = this;
    const at = Math.max(time, ctx.currentTime);
    const cost = spec.cost ?? 1;
    if (!this.pool.reserve(at, cost, priority)) return false;

    const { env } = spec;
    const end = at + spec.dur + env.release;
    const nodes: AudioNode[] = [];
    const starts: AudioScheduledSourceNode[] = [];
    const tuned: AudioParam[] = [];
    const gain = (value: number) => {
      const g = ctx.createGain();
      g.gain.value = value;
      nodes.push(g);
      return g;
    };

    const amp = gain(0);
    const cut = gain(1);
    let head: AudioNode = amp;
    if (spec.filter) {
      const f = spec.filter;
      const node = biquad(ctx, f.type, f.from, f.q ?? (f.type === 'bandpass' ? 1 : FLAT_Q));
      if (f.to !== undefined) {
        node.frequency.setValueAtTime(f.from, at);
        node.frequency.exponentialRampToValueAtTime(f.to, at + (f.time ?? spec.dur));
      }
      nodes.push(node);
      node.connect(amp);
      head = node;
    }

    const osc = (type: OscillatorType, freq: number, cents: number, to: AudioNode) => {
      const o = ctx.createOscillator();
      o.type = type;
      const base = Math.max(freq, TUNING.minFreq);
      o.frequency.setValueAtTime(base, at);
      let held = base;
      for (const g of spec.glide ?? []) {
        const target = Math.max(base * g.ratio, TUNING.minFreq);
        if (g.ramp !== undefined) o.frequency.setValueAtTime(held, at + g.at - g.ramp);
        o.frequency.exponentialRampToValueAtTime(target, at + g.at);
        held = target;
      }
      o.detune.value = cents;
      if (spec.tuned) {
        this.tune.connect(o.detune);
        tuned.push(o.detune);
      }
      o.connect(to);
      nodes.push(o);
      starts.push(o);
      return o;
    };

    const { src } = spec;
    const pitched: OscillatorNode[] = [];
    if (src.kind === 'osc') {
      const copies = src.spread ? 2 : 1;
      const mix = gain(1 / Math.sqrt(src.freqs.length * copies));
      mix.connect(head);
      const sides = Array.from({ length: copies }, (_, i) => {
        if (!src.wide) return mix;
        const p = ctx.createStereoPanner();
        p.pan.value = i === 0 ? -src.wide : src.wide;
        p.connect(mix);
        nodes.push(p);
        return p;
      });
      for (const f of src.freqs)
        sides.forEach((side, i) => {
          const cents = src.spread ? (i - 0.5) * src.spread : 0;
          pitched.push(osc(src.type, f, cents, side));
        });
    } else if (src.kind === 'fm') {
      const carrier = osc('sine', src.freq, 0, head);
      const depth = gain(0);
      const swing = src.freq * src.ratio;
      depth.gain.setValueAtTime(src.index * swing, at);
      ramp(depth.gain, src.indexEnd * swing, at, src.indexTime / 3);
      osc('sine', swing, 0, depth);
      depth.connect(carrier.frequency);
      pitched.push(carrier);
    } else {
      const n = ctx.createBufferSource();
      n.buffer = this.noises[src.color];
      n.loop = true;
      n.connect(head);
      nodes.push(n);
      starts.push(n);
    }

    const lfo = (rate: number, depth: number, delay: number, targets: AudioParam[]) => {
      const o = ctx.createOscillator();
      o.frequency.value = rate;
      const g = gain(0);
      g.gain.setValueAtTime(0, at);
      ramp(g.gain, depth, at + delay, 0.12);
      o.connect(g);
      for (const p of targets) g.connect(p);
      nodes.push(o);
      starts.push(o);
    };
    if (spec.vibrato)
      lfo(
        spec.vibrato.rate,
        spec.vibrato.cents,
        spec.vibrato.delay,
        pitched.map((o) => o.detune),
      );
    let tail: AudioNode = amp;
    if (spec.tremolo) {
      const shake = gain(1 - spec.tremolo.depth / 2);
      lfo(spec.tremolo.rate, spec.tremolo.depth / 2, 0, [shake.gain]);
      amp.connect(shake);
      tail = shake;
    }
    if (spec.pan) {
      const p = ctx.createStereoPanner();
      p.pan.value = spec.pan;
      nodes.push(p);
      tail.connect(p);
      tail = p;
    }
    tail.connect(cut);
    cut.connect(bus.dry);
    if (spec.verb) cut.connect(gain(spec.verb)).connect(bus.verb);
    if (spec.echo) cut.connect(gain(spec.echo)).connect(bus.echo);

    amp.gain.setValueAtTime(0, at);
    amp.gain.linearRampToValueAtTime(spec.level, at + env.attack);
    ramp(amp.gain, spec.level * env.sustain, at + env.attack, env.decay / 3);
    ramp(amp.gain, 0, at + Math.max(spec.dur, env.attack), env.release / TUNING.releaseConstants);

    for (const s of starts) {
      if (src.kind === 'noise' && s === starts[0])
        (s as AudioBufferSourceNode).start(at, this.rng.range(0, TUNING.noiseSeconds));
      else s.start(at);
      s.stop(end);
    }
    starts[0]!.onended = () => {
      for (const p of tuned) this.tune.disconnect(p);
      for (const n of nodes) n.disconnect();
    };

    this.pool.add({
      start: at,
      end,
      priority,
      cost,
      kill: (when) => {
        ramp(cut.gain, 0, when, TUNING.stealFade);
        for (const s of starts) s.stop(when + TUNING.stealTail);
      },
    });
    return true;
  }
}
