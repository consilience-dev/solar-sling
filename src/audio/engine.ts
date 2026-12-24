/** The whole sound of the game on one BaseAudioContext, live or offline. */
import type { GameEvent } from '@/contracts/events';
import type { RegionId } from '@/contracts/galaxy';
import type { GameMode } from '@/contracts/view';
import { clamp } from '@/core/dmath';
import type { SongKey } from './compose';
import { CrossingLayer, type CrossingSound } from './crossing';
import { type FlightParams, Layers } from './layers';
import { Music } from './music';
import { heard, type Medal, Sfx, type UiSound } from './sfx';
import { Bus, FLAT_Q, Synth } from './synth';

const TUNING = {
  /** Volume sliders are squared so the middle of the slider sounds like half. */
  volumePower: 2,
  volumeSlew: 0.05,
  limiter: { threshold: -5, ratio: 14, attack: 0.002, release: 0.14 },
  /** The safety curve is a straight line up to `knee` and never exceeds `ceiling`. */
  clip: { knee: 0.7, ceiling: 0.88, points: 4097 },
  /** Music opens up and drifts sharp with speed: a nod to blue-shift. */
  shiftCents: 45,
  toneClosedHz: 5200,
  toneOpenHz: 15000,
  toneSlew: 0.4,
  /** How far the music steps back for big moments. */
  duck: { depth: 0.35, hold: 0.5, recover: 0.5 },
  medalDuck: { depth: 0.25, hold: 1.1, recover: 0.6 },
  deathDuck: { depth: 0.08, hold: 2.6, recover: 1.2 },
};

export interface Volumes {
  master: number;
  music: number;
  sfx: number;
}

/** What a ship at rest far from everything sounds like. */
const SILENT: FlightParams = {
  beta: 0,
  w: 0,
  tetherOmega: 0,
  tetherHeat: 0,
  heat: 0,
  danger: 0,
  hunger: 0,
  dwPreview: 0,
};
const FLYING: ReadonlySet<GameMode> = new Set(['cruise', 'transit', 'finale']);

/** Linear below the knee, then a smooth bend that lands on the ceiling at full scale. */
export function softClip(x: number): number {
  const { knee, ceiling } = TUNING.clip;
  const a = Math.min(Math.abs(x), 1);
  if (a <= knee) return x;
  const t = (a - knee) / (1 - knee);
  const room = ceiling - knee;
  const slope = (1 - knee) / room;
  return Math.sign(x) * (knee + room * (1 - (1 - t) ** slope));
}

function createMaster(ctx: BaseAudioContext): GainNode {
  const input = ctx.createGain();
  const lim = ctx.createDynamicsCompressor();
  const t = TUNING.limiter;
  lim.threshold.value = t.threshold;
  lim.ratio.value = t.ratio;
  lim.knee.value = 0;
  lim.attack.value = t.attack;
  lim.release.value = t.release;
  // Undo the node's automatic make-up gain (0.6 of the reduction at full scale, per the spec).
  const undo = ctx.createGain();
  undo.gain.value = 10 ** ((0.6 * t.threshold * (1 - 1 / t.ratio)) / 20);
  const clip = ctx.createWaveShaper();
  const n = TUNING.clip.points;
  clip.curve = Float32Array.from({ length: n }, (_, i) => softClip((2 * i) / (n - 1) - 1));
  input.connect(lim).connect(undo).connect(clip).connect(ctx.destination);
  return input;
}

export class AudioEngine {
  readonly synth: Synth;
  private readonly music: Music;
  private readonly sfx: Sfx;
  private readonly layers: Layers;
  private readonly crossing: CrossingLayer;
  private readonly master: Bus;
  private readonly musicBus: Bus;
  readonly duckBus: Bus;
  private readonly sfxBus: Bus;
  private readonly tone: BiquadFilterNode;
  private mode: GameMode = 'boot';
  private shift = 0;
  /** The music of the menus keeps the energy of the last flight. */
  private lastW = 0;

  constructor(private readonly ctx: BaseAudioContext) {
    const out = createMaster(ctx);
    this.synth = new Synth(ctx, out);
    this.master = new Bus(ctx, this.synth.root);
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.frequency.value = TUNING.toneClosedHz;
    this.tone.Q.value = FLAT_Q;
    this.tone.connect(this.master.dry);
    this.musicBus = new Bus(ctx, { ...this.sends(this.master), dry: this.tone });
    this.duckBus = new Bus(ctx, this.sends(this.musicBus));
    this.sfxBus = new Bus(ctx, this.sends(this.master));
    this.music = new Music(this.synth, this.duckBus);
    this.sfx = new Sfx(this.synth, this.sfxBus, () => this.music.mood);
    this.layers = new Layers(this.synth, this.sfxBus, this.sfx);
    this.crossing = new CrossingLayer(this.synth, this.sfxBus, this.duckBus);
  }

  private sends(bus: Bus) {
    return { dry: bus.dry, verb: bus.verb, echo: bus.echo };
  }

  setVolumes(v: Volumes): void {
    const now = this.ctx.currentTime;
    const curve = (x: number) => clamp(x, 0, 1) ** TUNING.volumePower;
    this.master.setLevel(curve(v.master), now, TUNING.volumeSlew);
    this.musicBus.setLevel(curve(v.music), now, TUNING.volumeSlew);
    this.sfxBus.setLevel(curve(v.sfx), now, TUNING.volumeSlew);
  }
  setMode(mode: GameMode): void {
    this.mode = mode;
    this.music.setMode(mode);
    // Only flights send parameters, so without this the last hum, ticks and heartbeat would play on.
    // Boot is no menu: nothing is ever left for it, and the sound tests use it as a stage without music.
    if (!FLYING.has(mode) && mode !== 'boot') this.setParams({ ...SILENT, w: this.lastW });
  }
  setRegion(region: RegionId): void {
    this.music.setRegion(region);
  }
  setSeed(seed: number): void {
    this.music.setSeed(seed);
  }
  playUi(name: UiSound): void {
    this.sfx.ui(name, this.ctx.currentTime);
  }
  playLamp(step: number, side: number): void {
    this.sfx.lamp(this.ctx.currentTime, step, side);
  }
  get humLevel(): number {
    return this.layers.humLevel;
  }
  playMedal(medal: Medal): void {
    if (medal === 0) return;
    const now = this.ctx.currentTime;
    const d = TUNING.medalDuck;
    this.duckBus.dip(d.depth, now, d.hold, d.recover);
    this.sfx.medal(medal, now);
  }
  get bpm(): number {
    return this.music.bpm;
  }
  /** The song playing now, for tests and the diagnostics overlay. */
  get song(): SongKey | null {
    return this.music.playing;
  }

  handleEvents(events: readonly GameEvent[]): void {
    const now = this.ctx.currentTime;
    for (const raw of events) {
      const e = heard(raw);
      this.sfx.event(e, now);
      if (e.type === 'death') {
        this.music.setLost();
        const d = TUNING.deathDuck;
        this.duckBus.dip(d.depth, now, d.hold, d.recover);
      } else if (e.type === 'docked' || (e.type === 'tetherRelease' && e.quality === 'perfect')) {
        const d = TUNING.duck;
        this.duckBus.dip(d.depth, now, d.hold, d.recover);
      }
    }
  }

  setParams(p: FlightParams): void {
    const now = this.ctx.currentTime;
    const flying = FLYING.has(this.mode);
    this.lastW = p.w;
    this.layers.set(p, now, flying);
    this.music.setDrive(p.w, p.danger, flying ? (p.pace ?? 1) : 1);
    const speed = flying ? clamp(p.beta, 0, 1) ** 2 : 0;
    if (Math.abs(speed - this.shift) < 0.002) return;
    this.shift = speed;
    this.synth.tune.offset.setTargetAtTime(TUNING.shiftCents * speed, now, TUNING.toneSlew);
    const hz = TUNING.toneClosedHz * (TUNING.toneOpenHz / TUNING.toneClosedHz) ** speed;
    this.tone.frequency.setTargetAtTime(hz, now, TUNING.toneSlew);
  }

  /** The crossing between two stars as it is now, or null outside of one. */
  setCrossing(sound: Readonly<CrossingSound> | null): void {
    this.crossing.set(sound, this.ctx.currentTime);
  }

  /** Runs the schedulers. Call every few tens of milliseconds. */
  tick(): void {
    const now = this.ctx.currentTime;
    this.music.tick(now);
    this.layers.tick(now);
    this.crossing.tick(now);
  }
}
