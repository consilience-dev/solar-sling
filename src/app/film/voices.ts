import { derive, makeRng } from '@/core/prng';
import { duckPoints, type Plan, placeSound } from './plan';

/** The recorded voices and sounds. Their clock is the film's clock. */

const TUNING = {
  /** How a voice sounds: only this band of it, in Hz, how loud, and how much of which room, in seconds. */
  fx: {
    dry: { band: null, level: 1, room: 0.1, wet: 0.1 },
    ear: { band: [180, 6000], level: 0.85, room: 0, wet: 0 },
    speaker: { band: [250, 4500], level: 0.95, room: 0.45, wet: 0.24 },
  },
  /** Nothing in the mix gets louder than this, in dB. */
  limit: { threshold: -3, knee: 2, ratio: 20, attack: 0.002, release: 0.15 },
  /** Sound is planned this far ahead when it starts, in seconds. */
  lead: 0.06,
  /** The film waits this long for the sound to start, in milliseconds. */
  patience: 600,
} as const;
type Point = { at: number; gain: number };

export class Voices {
  private readonly context = new AudioContext();
  private readonly buffers = new Map<string, AudioBuffer>();
  private playing: AudioBufferSourceNode[] = [];
  /** The time on the sound's clock at which the film began, or null while it stands still. */
  private began: number | null = null;

  private readonly master = new DynamicsCompressorNode(this.context, TUNING.limit);
  /** Music and sounds each go through one volume, which goes down under voices. */
  private buses: GainNode[] = [];
  private readonly rooms = new Map<number, AudioBuffer>();

  constructor(private readonly plan: Plan) {
    this.master.connect(this.context.destination);
  }

  async load(base: string): Promise<void> {
    const files = [...this.plan.voice, ...this.plan.sounds].flatMap((c) => c.file ?? []);
    await Promise.all(
      [...new Set(files)].map(async (file) => {
        const answer = await fetch(`${base}${file}`);
        if (!answer.ok) throw new Error(`The sound ${file} is missing`);
        this.buffers.set(file, await this.context.decodeAudioData(await answer.arrayBuffer()));
      }),
    );
  }

  async play(from: number): Promise<void> {
    this.stop();
    // Without a real click the browser may never let the sound start. The film plays on without it.
    await Promise.race([
      this.context.resume(),
      new Promise((done) => setTimeout(done, TUNING.patience)),
    ]);
    const start = this.context.currentTime + TUNING.lead;
    this.began = start - from;
    for (const v of this.plan.voice) {
      const buffer = v.file && this.buffers.get(v.file);
      if (!buffer || v.at + v.dur <= from) continue;
      const source = this.source(buffer);
      const into = Math.max(0, from - v.at);
      this.dress(source, v.fx);
      source.start(this.began + Math.max(v.at, from), (v.from ?? 0) + into, v.dur - into);
    }
    const [music, sounds] = [this.bus('music', from), this.bus('sounds', from)];
    for (const c of this.plan.sounds) {
      const buffer = c.file && this.buffers.get(c.file);
      const place = buffer && placeSound(c, buffer.duration, from);
      if (!buffer || !place) continue;
      const source = this.source(buffer);
      source.loop = c.loop ?? false;
      const volume = this.context.createGain();
      source.connect(volume).connect(c.id.startsWith('M') ? music : sounds);
      this.follow(volume, place.points);
      source.start(this.began + place.start, place.offset);
      if (Number.isFinite(place.end)) source.stop(this.began + place.end);
    }
  }
  private source(buffer: AudioBuffer): AudioBufferSourceNode {
    const source = new AudioBufferSourceNode(this.context, { buffer });
    this.playing.push(source);
    return source;
  }
  private bus(kind: 'music' | 'sounds', from: number): GainNode {
    const node = this.context.createGain();
    node.connect(this.master);
    this.buses.push(node);
    const { duck, voice } = this.plan;
    const heard = voice.filter((v) => v.file && this.buffers.has(v.file));
    if (duck) this.follow(node, duckPoints(heard, duck[kind], duck, from));
    return node;
  }
  private follow({ gain }: GainNode, points: readonly Point[]): void {
    points.forEach((p, i) => {
      const when = this.began! + p.at;
      if (i === 0) gain.setValueAtTime(p.gain, when);
      else gain.linearRampToValueAtTime(p.gain, when);
    });
  }
  /** Puts a voice into an earpiece, on the ship's speakers, or into the small room of the picture. */
  private dress(source: AudioNode, fx = 'dry'): void {
    const { context } = this;
    const { band, level, room, wet } = TUNING.fx[fx as keyof typeof TUNING.fx] ?? TUNING.fx.dry;
    let end = source;
    if (band)
      end = source
        .connect(new BiquadFilterNode(context, { type: 'highpass', frequency: band[0] }))
        .connect(new BiquadFilterNode(context, { type: 'lowpass', frequency: band[1] }));
    end.connect(new GainNode(context, { gain: level })).connect(this.master);
    if (room > 0)
      end
        .connect(new ConvolverNode(context, { buffer: this.room(room) }))
        .connect(new GainNode(context, { gain: wet * level }))
        .connect(this.master);
  }
  /** The echo of a room: noise that dies away. */
  private room(seconds: number): AudioBuffer {
    const known = this.rooms.get(seconds);
    if (known) return known;
    const { sampleRate } = this.context;
    const buffer = this.context.createBuffer(2, Math.ceil(seconds * sampleRate), sampleRate);
    for (let c = 0; c < 2; c++) {
      const rng = makeRng(derive(c, 'film-room'));
      const data = buffer.getChannelData(c);
      for (let i = 0; i < data.length; i++) data[i] = rng.normal() * (1 - i / data.length) ** 3;
    }
    this.rooms.set(seconds, buffer);
    return buffer;
  }

  stop(): void {
    for (const s of this.playing) s.stop();
    for (const b of this.buses) b.disconnect();
    this.playing = [];
    this.buses = [];
    this.began = null;
  }

  /** Where in the film the sound is that is heard now, or null if none runs. */
  get time(): number | null {
    if (this.began === null || this.context.state !== 'running') return null;
    return this.context.currentTime - (this.context.outputLatency || 0) - this.began;
  }
}
