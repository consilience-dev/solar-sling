import type { Plan } from './plan';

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
    for (const c of [...this.plan.voice, ...this.plan.sounds]) {
      const buffer = c.file && this.buffers.get(c.file);
      if (!buffer || c.at + buffer.duration <= from) continue;
      const source = this.context.createBufferSource();
      source.buffer = buffer;
      this.path(source, 'gain' in c ? c.gain : 1, 'fx' in c ? c.fx : undefined);
      source.start(this.began + Math.max(c.at, from), Math.max(0, from - c.at));
      this.playing.push(source);
    }
  }
  private path(source: AudioNode, gain = 1, fx?: string): void {
    const { context } = this;
    let end = source;
    if (fx === 'ear')
      for (const [type, frequency] of [
        ['highpass', TUNING.ear.low],
        ['lowpass', TUNING.ear.high],
      ] as const) {
        const filter = new BiquadFilterNode(context, { type, frequency });
        end.connect(filter);
        end = filter;
      }
    end.connect(new GainNode(context, { gain })).connect(context.destination);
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
