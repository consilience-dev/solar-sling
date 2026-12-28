/** The film's sound: voices, effects and music in one file. Its clock is the film's clock. */

const TUNING = {
  /** Sound is planned this far ahead when it starts, in seconds. */
  lead: 0.06,
  /** The film waits this long for the sound to start, in milliseconds. */
  patience: 600,
} as const;

export class Mix {
  private readonly context = new AudioContext();
  private buffer: AudioBuffer | null = null;
  private source: AudioBufferSourceNode | null = null;
  /** The time on the sound's clock at which the film began, or null while it stands still. */
  private began: number | null = null;

  async load(file: string): Promise<void> {
    const answer = await fetch(file);
    if (!answer.ok) throw new Error(`The sound ${file} is missing`);
    this.buffer = await this.context.decodeAudioData(await answer.arrayBuffer());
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
    if (!this.buffer || from >= this.buffer.duration) return;
    this.source = new AudioBufferSourceNode(this.context, { buffer: this.buffer });
    this.source.connect(this.context.destination);
    this.source.start(start, from);
  }
  stop(): void {
    this.source?.stop();
    this.source = null;
    this.began = null;
  }

  /** Where in the film the sound is that is heard now, or null if none runs. */
  get time(): number | null {
    if (this.began === null || this.context.state !== 'running') return null;
    return this.context.currentTime - (this.context.outputLatency || 0) - this.began;
  }
}
