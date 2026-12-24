/**
 * The crossing between two stars, heard from inside the ship. Outside there is nothing to hear, so everything here
 * comes through the hull: the drive and the strain while it burns, and once it is out only the pilot's breath and a
 * clock. The silence says how fast the ship is, so nothing may soften the cut into it.
 */
import { clamp } from '@/core/dmath';
import { Follow } from './layers';
import { type Bus, FLAT_Q, type Synth, type VoiceSpec } from './synth';

const TUNING = {
  /** Low frequencies follow the speed in octaves above `hz`. */
  drive: { hz: 41, octaves: 1.7, level: 0.24, subLevel: 0.1, dullHz: 220, brightHz: 2600 },
  roar: { level: 0.8, lowHz: 260, highHz: 2900 },
  /** All of it together: how loud it is at the lowest speed, as a share of the highest. */
  least: 0.2,
  /** The hull sings and shakes near the top speed. */
  strain: { level: 0.13, ratios: [5.04, 7.13], power: 3, shakeHz: [5, 17], shake: 0.6 },
  /** s. The drive goes out within a few hundredths of a second, and comes on almost as fast. */
  cut: 0.012,
  light: 0.02,
  follow: 0.08,
  music: { cut: 0.03, back: 0.6 },
  /** s after the cut, and between two. */
  tick: { first: 0.3, every: 0.5 },
  breath: { first: 0.5, every: 3.2, out: 1.1 },
  /** Steals from nothing that matters, and is never stolen by the small sounds. */
  priority: { quiet: 5, loud: 9 },
};

/** The drive lights at the start as well, but the brake is the one that throws everybody forward. */
const SLAM = { start: 0.55, brake: 1 };

const slam = (size: number): VoiceSpec[] => [
  {
    src: { kind: 'osc', type: 'sine', freqs: [118] },
    ...{ dur: 0.35, level: 0.62 * size, glide: [{ at: 0.3, ratio: 0.27 }] },
    env: { attack: 0.003, decay: 0.5, sustain: 0.4, release: 0.5 },
  },
  {
    src: { kind: 'noise', color: 'pink' },
    ...{ dur: 0.2, level: 0.6 * size, verb: 0.35 },
    env: { attack: 0.002, decay: 0.3, sustain: 0.2, release: 0.5 },
    filter: { type: 'lowpass', from: 5200, to: 180, time: 0.5 },
  },
];

/** The relay that shuts the drive off: short and dry, so that the quiet begins at once. */
const CLUNK: VoiceSpec = {
  src: { kind: 'fm', freq: 92, ratio: 2.7, index: 3, indexEnd: 0.1, indexTime: 0.05 },
  ...{ dur: 0.03, level: 0.3 },
  env: { attack: 0.001, decay: 0.06, sustain: 0.1, release: 0.05 },
};

const tick = (isTock: boolean): VoiceSpec => ({
  src: {
    kind: 'fm',
    freq: isTock ? 1650 : 2100,
    ratio: 1.41,
    index: 2,
    indexEnd: 0,
    indexTime: 0.01,
  },
  ...{ dur: 0.008, level: 0.035 },
  env: { attack: 0.001, decay: 0.012, sustain: 0.05, release: 0.03 },
});

const BREATH_IN: VoiceSpec = {
  src: { kind: 'noise', color: 'pink' },
  ...{ dur: 0.75, level: 0.13 },
  env: { attack: 0.55, decay: 0.3, sustain: 0.6, release: 0.18 },
  filter: { type: 'bandpass', from: 650, to: 1250, time: 0.75, q: 1.6 },
};
const BREATH_OUT: VoiceSpec = {
  src: { kind: 'noise', color: 'pink' },
  ...{ dur: 0.5, level: 0.15 },
  env: { attack: 0.18, decay: 0.8, sustain: 0.35, release: 0.7 },
  filter: { type: 'bandpass', from: 900, to: 380, time: 1.1, q: 1.4 },
};

export interface CrossingSound {
  /** `burn` and `brake` with the drive lit, `coast` with it out. After the arrival there is no crossing to hear. */
  part: 'burn' | 'coast' | 'brake';
  /** The speed level as a share of the highest of this crossing, 0 to 1. */
  speed: number;
}

export class CrossingLayer {
  private part: CrossingSound['part'] | null = null;
  private readonly gate: AudioParam;
  private readonly pitches: { ratio: number; follow: Follow }[];
  private readonly swell: Follow;
  private readonly tone: Follow;
  private readonly roarHz: Follow;
  private readonly strain: Follow;
  private readonly shake: Follow;
  private readonly shakeDepth: Follow;
  private nextTick = 0;
  private nextBreath = 0;
  private ticks = 0;

  constructor(
    private readonly synth: Synth,
    private readonly bus: Bus,
    private readonly music: Bus,
  ) {
    const { ctx } = synth;
    const { drive, roar, strain, follow } = TUNING;
    const gain = (value: number, to: AudioNode) => {
      const node = ctx.createGain();
      node.gain.value = value;
      node.connect(to);
      return node;
    };
    const filter = (type: BiquadFilterType, hz: number, q: number, to: AudioNode) => {
      const node = ctx.createBiquadFilter();
      node.type = type;
      node.frequency.value = hz;
      node.Q.value = q;
      node.connect(to);
      return node;
    };
    const osc = (type: OscillatorType, ratio: number, cents: number, to: AudioNode) => {
      const node = ctx.createOscillator();
      node.type = type;
      node.frequency.value = drive.hz * ratio;
      node.detune.value = cents;
      node.connect(to);
      node.start();
      return { ratio, follow: new Follow(node.frequency, follow) };
    };

    const gate = gain(0, bus.dry);
    this.gate = gate.gain;
    const swell = gain(TUNING.least, gate);
    const tone = filter('lowpass', drive.dullHz, FLAT_Q, gain(drive.level, swell));
    const shaken = gain(1, swell);
    const strainGain = gain(0, shaken);
    this.pitches = [
      osc('sawtooth', 1, -9, tone),
      osc('sawtooth', 1, 9, tone),
      osc('sine', 1, 0, gain(drive.subLevel, swell)),
      ...strain.ratios.map((ratio) => osc('triangle', ratio, 0, strainGain)),
    ];
    const lfo = ctx.createOscillator();
    const depth = gain(0, shaken.gain as unknown as AudioNode);
    lfo.connect(depth);
    lfo.start();
    const roarGain = gain(roar.level, swell);
    const band = filter('bandpass', roar.lowHz, 0.5, roarGain);
    synth.noiseLoop('pink').connect(band);

    this.tone = new Follow(tone.frequency, follow);
    this.roarHz = new Follow(band.frequency, follow);
    this.swell = new Follow(swell.gain, follow);
    this.strain = new Follow(strainGain.gain, follow);
    this.shake = new Follow(lfo.frequency, follow);
    this.shakeDepth = new Follow(depth.gain, follow);
  }

  /** Null outside of a crossing. Call it on every frame of one. */
  set(sound: Readonly<CrossingSound> | null, now: number): void {
    const part = sound?.part ?? null;
    if (part !== this.part) this.turnTo(part, now);
    if (sound && part !== 'coast') this.drive(clamp(sound.speed, 0, 1), now);
  }

  private turnTo(part: CrossingSound['part'] | null, now: number): void {
    const was = this.part;
    this.part = part;
    const isLit = part === 'burn' || part === 'brake';
    const { cut, light, music } = TUNING;
    this.gate.setTargetAtTime(isLit ? 1 : 0, now, isLit ? light : cut);
    const isQuiet = part === 'coast';
    this.music.setLevel(isQuiet ? 0 : 1, now, isQuiet ? music.cut : music.back);
    if (isLit)
      for (const voice of slam(SLAM[part === 'burn' ? 'start' : 'brake'])) this.loud(voice, now);
    if (!isQuiet) return;
    if (was === 'burn') this.loud(CLUNK, now);
    this.nextTick = now + TUNING.tick.first;
    this.nextBreath = now + TUNING.breath.first;
    this.ticks = 0;
  }

  private drive(speed: number, now: number): void {
    const { drive, roar, strain } = TUNING;
    const hz = drive.hz * 2 ** (drive.octaves * speed);
    for (const { ratio, follow } of this.pitches) follow.to(hz * ratio, now);
    const between = (from: number, to: number) => from * (to / from) ** speed;
    this.tone.to(between(drive.dullHz, drive.brightHz), now);
    this.roarHz.to(between(roar.lowHz, roar.highHz), now);
    this.swell.to(between(TUNING.least, 1), now);
    const near = speed ** strain.power;
    this.strain.to(strain.level * near, now);
    this.shake.to(strain.shakeHz[0]! + (strain.shakeHz[1]! - strain.shakeHz[0]!) * speed, now);
    this.shakeDepth.to(strain.shake * near, now);
  }

  private loud(voice: VoiceSpec, at: number): void {
    this.synth.play(voice, at, this.bus, TUNING.priority.loud);
  }

  /** The clock and the breath go on for as long as the drive is out. */
  tick(now: number): void {
    if (this.part !== 'coast') return;
    const { tick: clock, breath, priority } = TUNING;
    const quiet = (voice: VoiceSpec, at: number) =>
      this.synth.play(voice, at, this.bus, priority.quiet);
    if (now >= this.nextTick) {
      quiet(tick(this.ticks++ % 2 === 1), now);
      this.nextTick = now + clock.every;
    }
    if (now >= this.nextBreath) {
      quiet(BREATH_IN, now);
      quiet(BREATH_OUT, now + breath.out);
      this.nextBreath = now + breath.every;
    }
  }
}
