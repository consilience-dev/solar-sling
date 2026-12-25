const TUNING = { queries: 4, blend: 0.1 };

interface TimerExtension {
  readonly TIME_ELAPSED_EXT: number;
  readonly GPU_DISJOINT_EXT: number;
}

/** GPU time per frame. Results arrive a few frames late and are averaged. `ms` stays null when unsupported. */
export class GpuTimer {
  ms: number | null = null;
  private readonly ext: TimerExtension | null;
  private readonly idle: WebGLQuery[] = [];
  private readonly pending: { query: WebGLQuery; tell?: (ms: number) => void }[] = [];
  private active: WebGLQuery | null = null;
  private tell: ((ms: number) => void) | undefined;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension | null;
    if (!this.ext) return;
    for (let i = 0; i < TUNING.queries; i++) {
      const q = gl.createQuery();
      if (q) this.idle.push(q);
    }
  }

  /** `tell` gets the time of what is drawn until `end`, some frames later. Only one timer can run at a time. */
  begin(tell?: (ms: number) => void): void {
    if (!this.ext) return;
    this.tell = tell;
    this.collect(this.ext);
    this.active = this.idle.pop() ?? null;
    if (this.active) this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this.active);
  }

  end(): void {
    if (!this.ext || !this.active) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.pending.push({ query: this.active, tell: this.tell });
    this.active = null;
  }

  private collect(ext: TimerExtension): void {
    const { gl } = this;
    const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT) as boolean;
    while (this.pending.length > 0) {
      const { query: q, tell } = this.pending[0]!;
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return;
      const ms = (gl.getQueryParameter(q, gl.QUERY_RESULT) as number) / 1e6;
      this.pending.shift();
      this.idle.push(q);
      if (disjoint || !(ms > 0)) continue;
      tell?.(ms);
      this.ms = this.ms === null ? ms : this.ms + TUNING.blend * (ms - this.ms);
    }
  }

  dispose(): void {
    for (const q of [...this.idle, ...this.pending.map((p) => p.query)]) this.gl.deleteQuery(q);
    this.idle.length = 0;
    this.pending.length = 0;
  }
}
