import { type Plan, placeSound } from './plan';

/** The recorded voices and sounds. Their clock is the film's clock. */

const TUNING = {
  /** How a voice sounds in somebody's ear: only this band of it. In Hz. */
  ear: { low: 320, high: 3600 },
  /** Sound is planned this far ahead when it starts, in seconds. */
  lead: 0.06,
  /** The film waits this long for the sound to start, in milliseconds. */
  patience: 600,
} as const;

export class Voices {
  private readonly context = new AudioContext();
  private readonly buffers = new Map<string, AudioBuffer>();
  private playing: AudioBufferSourceNode[] = [];
  /** The time on the sound's clock at which the film began, or null while it stands still. */
  private began: number | null = null;

  constructor(private readonly plan: Plan) {}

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
      this.ear(source, v.fx).connect(this.context.destination);
      source.start(this.began + Math.max(v.at, from), (v.from ?? 0) + into, v.dur - into);
    }
    for (const c of this.plan.sounds) {
      const buffer = c.file && this.buffers.get(c.file);
      const place = buffer && placeSound(c, buffer.duration, from);
      if (!buffer || !place) continue;
      const source = this.source(buffer);
      source.loop = c.loop ?? false;
      const { gain } = this.volume(source);
      place.points.forEach((p, i) => {
        const when = this.began! + p.at;
        if (i === 0) gain.setValueAtTime(p.gain, when);
        else gain.linearRampToValueAtTime(p.gain, when);
      });
      source.start(this.began + place.start, place.offset);
      if (Number.isFinite(place.end)) source.stop(this.began + place.end);
    }
  }
  private source(buffer: AudioBuffer): AudioBufferSourceNode {
    const source = new AudioBufferSourceNode(this.context, { buffer });
    this.playing.push(source);
    return source;
  }
  /** What lies between a sound and the speakers. */
  private volume(source: AudioNode): GainNode {
    const node = this.context.createGain();
    source.connect(node).connect(this.context.destination);
    return node;
  }
  private ear(source: AudioNode, fx?: string): AudioNode {
    if (fx !== 'ear') return source;
    const { context } = this;
    const { low, high } = TUNING.ear;
    return source
      .connect(new BiquadFilterNode(context, { type: 'highpass', frequency: low }))
      .connect(new BiquadFilterNode(context, { type: 'lowpass', frequency: high }));
  }

  stop(): void {
    for (const s of this.playing) s.stop();
    this.playing = [];
    this.began = null;
  }

  /** Where in the film the sound is that is heard now, or null if none runs. */
  get time(): number | null {
    if (this.began === null || this.context.state !== 'running') return null;
    return this.context.currentTime - (this.context.outputLatency || 0) - this.began;
  }
}
