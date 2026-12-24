/**
 * Continuous sounds: tether hum, speed bed, flow rush, heat sizzle. Their nodes are made once and only
 * their parameters move. The heartbeat and the winch clicks are timed here and played as effects.
 */
import type { AudioParams } from '@/contracts/view';
import { clamp, smoothstep } from '@/core/dmath';
import type { Sfx } from './sfx';
import { type Bus, FLAT_Q, type Synth } from './synth';

const TUNING = {
  slew: 0.035,
  slowSlew: 0.15,
  maxTickGap: 0.2,
  hum: {
    /** Pitch = base * omega^power: about three octaves from 1 rad/s to the fastest possible spin. */
    baseHz: 98,
    power: 0.7,
    minOmega: 0.2,
    /** Above what the tightest anchor (4 su) allows, about 15 rad/s, so pitch never stops climbing. */
    maxOmega: 20,
    level: 0.055,
    swellLevel: 0.13,
    dullHz: 320,
    brightHz: 2600,
    /** The harmony voice that blooms at the sweet spot. */
    shimmerLevel: 0.5,
    /** Used only when the app does not say what the best gain on this circle is. */
    unknownPeakFloor: 0.22,
    /** High, so the bloom narrows around the best moment. */
    swellPower: 4,
    /** A sling with this much to gain swells fully; tiny ones still bloom, but down to `smallest`. */
    fullSling: 0.35,
    smallest: 0.45,
    verb: 0.35,
    wobbleHz: [3, 12] as const,
    wobbleDepth: 0.4,
    wobbleFrom: 0.45,
    /** Near overheat the line strains: it bends sharp, gets louder and a rubbing overtone joins. */
    strainFrom: 0.5,
    strainBend: 0.12,
    strainLevel: 0.05,
    strainTone: 0.28,
  },
  /** Winch clicks: this many per turn, counted in real time, so they race as the spin winds up. */
  ratchet: { perTurn: 4, minGap: 0.07 },
  /** Overheat warning: ticks that quicken and climb with heat alone. They take over from the winch. */
  warning: { from: 0.6, slowGap: 0.3, fastGap: 0.065 },
  bed: { level: 0.34, lowHz: 180, highHz: 1500, airLevel: 0.05, airHz: 5200 },
  /** A soft, high rush that comes up while in flow. */
  flow: { level: 0.4, hz: 1900, q: 1.1, slew: 0.35 },
  sizzle: { level: 0.5, hissLevel: 0.05, from: 0.25 },
  heart: { from: 0.45, slowSeconds: 1.05, fastSeconds: 0.48 },
};

export interface FlightParams extends AudioParams {
  /**
   * Best rapidity gain reachable on the current tether circle: `ReleasePreview.wBest` minus the
   * rapidity at engage. Without it the hum can only guess, and blooms early on a first turn.
   */
  dwBest?: number;
  /** Sim seconds per real second. Spin clicks and music tempo follow it. Absent = 1. */
  pace?: number;
}

/** 0..1, reaching 1 exactly when the gain on offer equals the best one. */
export const sweetness = (dwPreview: number, dwBest: number): number =>
  dwBest > 0 ? clamp(dwPreview / dwBest, 0, 1) ** TUNING.hum.swellPower : 0;

export const humHz = (omega: number): number =>
  TUNING.hum.baseHz *
  clamp(Math.abs(omega), TUNING.hum.minOmega, TUNING.hum.maxOmega) ** TUNING.hum.power;

/** Moves an AudioParam only when the target really changed, so idle frames cost nothing. */
export class Follow {
  /** Current target. */
  last = Number.NaN;
  constructor(
    private readonly param: AudioParam,
    private readonly tau = TUNING.slew,
  ) {}
  to(value: number, now: number): void {
    if (Math.abs(value - this.last) <= Math.abs(this.last) * 0.002 + 1e-5) return;
    this.last = value;
    this.param.setTargetAtTime(value, now, this.tau);
  }
}

export class Layers {
  private readonly humPitch: Follow[];
  private readonly ratios: number[];
  private readonly humGain: Follow;
  private readonly humTone: Follow;
  private readonly shimmer: Follow;
  private readonly strain: Follow;
  private readonly wobbleRate: Follow;
  private readonly wobbleDepth: Follow;
  private readonly bedGain: Follow;
  private readonly bedPitch: Follow;
  private readonly airGain: Follow;
  private readonly flowGain: Follow;
  private readonly sizzleGain: Follow;
  private readonly hissGain: Follow;
  private bestPreview = 0;
  private danger = 0;
  /** Real turns per second around the anchor. */
  private spin = 0;
  private tension = 0;
  private clicks = 0;
  private lastTick = 0;
  private lastClick = 0;
  private nextWarning = 0;
  private nextBeat = 0;

  constructor(
    synth: Synth,
    bus: Bus,
    private readonly sfx: Sfx,
  ) {
    const { ctx } = synth;
    const gain = (value: number, to: AudioNode) => {
      const g = ctx.createGain();
      g.gain.value = value;
      g.connect(to);
      return g;
    };
    const filter = (type: BiquadFilterType, freq: number, q: number, to: AudioNode) => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      f.connect(to);
      return f;
    };
    const osc = (type: OscillatorType, ratio: number, cents: number, to: AudioNode) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = TUNING.hum.baseHz * ratio;
      o.detune.value = cents;
      o.connect(to);
      o.start();
      return { ratio, param: o.frequency };
    };

    const h = TUNING.hum;
    const hum = gain(0, bus.dry);
    hum.connect(gain(h.verb, bus.verb));
    const wobble = gain(1, hum);
    const tone = filter('lowpass', TUNING.hum.dullHz, 2, wobble);
    const shimmer = gain(0, wobble);
    const strain = gain(0, wobble);
    const oscs = [
      // One saw, not a detuned pair: beating would sound like a false sweet spot.
      osc('sawtooth', 1, 0, gain(0.8, tone)),
      osc('sine', 1, 0, gain(0.7, wobble)),
      osc('sine', 3, 0, gain(0.6, shimmer)),
      osc('sine', 4, 0, gain(0.4, shimmer)),
      // A minor ninth above: uneasy, and only heard near overheat.
      osc('triangle', 2.12, 0, strain),
    ];
    this.humPitch = oscs.map((o) => new Follow(o.param));
    this.ratios = oscs.map((o) => o.ratio);
    const lfo = ctx.createOscillator();
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 0;
    lfoDepth.connect(wobble.gain);
    lfo.connect(lfoDepth);
    lfo.start();

    const bedGain = gain(0, bus.dry);
    const bed = filter('bandpass', TUNING.bed.lowHz, 0.6, bedGain);
    const airGain = gain(0, bus.dry);
    const pink = synth.noiseLoop('pink');
    pink.connect(bed);
    pink.connect(filter('highpass', TUNING.bed.airHz, FLAT_Q, airGain));

    const flowGain = gain(0, bus.dry);
    flowGain.connect(gain(h.verb, bus.verb));
    pink.connect(filter('bandpass', TUNING.flow.hz, TUNING.flow.q, flowGain));

    const sizzleGain = gain(0, bus.dry);
    synth.noiseLoop('crackle').connect(filter('bandpass', 3400, 0.8, sizzleGain));
    const hissGain = gain(0, bus.dry);
    pink.connect(filter('highpass', 3000, FLAT_Q, hissGain));

    this.humGain = new Follow(hum.gain);
    this.humTone = new Follow(tone.frequency);
    this.shimmer = new Follow(shimmer.gain);
    this.strain = new Follow(strain.gain);
    this.wobbleRate = new Follow(lfo.frequency);
    this.wobbleDepth = new Follow(lfoDepth.gain);
    this.bedGain = new Follow(bedGain.gain, TUNING.slowSlew);
    this.bedPitch = new Follow(bed.frequency, TUNING.slowSlew);
    this.airGain = new Follow(airGain.gain, TUNING.slowSlew);
    this.flowGain = new Follow(flowGain.gain, TUNING.flow.slew);
    this.sizzleGain = new Follow(sizzleGain.gain, TUNING.slowSlew);
    this.hissGain = new Follow(hissGain.gain, TUNING.slowSlew);
  }

  set(p: FlightParams, now: number, flying: boolean): void {
    const h = TUNING.hum;
    const omega = Math.abs(p.tetherOmega);
    if (flying && omega > 0) {
      this.bestPreview = Math.max(this.bestPreview, p.dwPreview);
      const best = p.dwBest ?? Math.max(this.bestPreview, h.unknownPeakFloor);
      const sweet = sweetness(p.dwPreview, best);
      const size = h.smallest + (1 - h.smallest) * clamp(best / h.fullSling, 0, 1);
      const strain = smoothstep(h.strainFrom, 1, p.tetherHeat);
      const hz = humHz(omega) * (1 + h.strainBend * strain);
      this.humPitch.forEach((f, i) => {
        f.to(hz * this.ratios[i]!, now);
      });
      this.humGain.to(h.level + h.strainLevel * strain + h.swellLevel * size * sweet, now);
      this.strain.to(h.strainTone * strain, now);
      this.spin = (omega * (p.pace ?? 1)) / (2 * Math.PI);
      this.tension = clamp(p.tetherHeat, 0, 1);
      this.humTone.to(h.dullHz + hz + (h.brightHz - h.dullHz) * sweet, now);
      this.shimmer.to(h.shimmerLevel * sweet, now);
      const hot = smoothstep(h.wobbleFrom, 1, p.tetherHeat);
      this.wobbleRate.to(h.wobbleHz[0] + (h.wobbleHz[1] - h.wobbleHz[0]) * hot, now);
      this.wobbleDepth.to(h.wobbleDepth * hot, now);
    } else {
      this.bestPreview = 0;
      this.humGain.to(0, now);
      this.spin = 0;
      this.clicks = 0;
      this.nextWarning = 0;
    }

    const b = TUNING.bed;
    const speed = flying ? clamp(p.beta, 0, 1) : 0;
    this.bedGain.to(b.level * speed * speed, now);
    this.bedPitch.to(b.lowHz * (b.highHz / b.lowHz) ** speed, now);
    this.airGain.to(b.airLevel * smoothstep(1, 3.2, flying ? p.w : 0), now);
    this.flowGain.to(TUNING.flow.level * (flying ? clamp(p.flow ?? 0, 0, 1) : 0), now);
    const heat = flying ? smoothstep(TUNING.sizzle.from, 1, p.heat) : 0;
    this.sizzleGain.to(TUNING.sizzle.level * heat, now);
    this.hissGain.to(TUNING.sizzle.hissLevel * heat, now);

    this.danger = flying ? p.danger : 0;
  }

  /** Where the hum's volume is heading. */
  get humLevel(): number {
    return this.humGain.last;
  }

  tick(now: number): void {
    const { heart, ratchet, warning } = TUNING;
    const dt = clamp(now - this.lastTick, 0, TUNING.maxTickGap);
    this.lastTick = now;
    this.clicks += this.spin * ratchet.perTurn * dt;
    const alarm = clamp((this.tension - warning.from) / (1 - warning.from), 0, 1);
    if (this.spin > 0 && alarm > 0) {
      this.clicks = 0;
      // Placed at exact times inside the coming scheduler step, so the quickening is even.
      const gap = warning.slowGap + (warning.fastGap - warning.slowGap) * alarm;
      this.nextWarning = Math.max(this.nextWarning, now);
      for (; this.nextWarning < now + dt; this.nextWarning += gap)
        this.sfx.overheatTick(this.nextWarning, alarm);
    } else if (this.clicks >= 1 && now - this.lastClick >= ratchet.minGap) {
      this.clicks %= 1;
      this.lastClick = now;
      this.sfx.ratchet(now);
    }
    if (this.danger > heart.from && now >= this.nextBeat) {
      const k = smoothstep(heart.from, 1, this.danger);
      this.sfx.heartbeat(now, 0.35 + 0.65 * k);
      this.nextBeat = now + heart.slowSeconds + (heart.fastSeconds - heart.slowSeconds) * k;
    }
  }
}
