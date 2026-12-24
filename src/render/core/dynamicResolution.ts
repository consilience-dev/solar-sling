const TUNING = {
  targetMs: 16.6,
  step: 0.05,
  /** Weight of the newest frame in the moving average. */
  blend: 0.08,
  /** Longer gaps are tab switches or loading, not slow rendering. */
  ignoreAboveMs: 250,
  /** A frame counts for at most this much, so a single hitch never looks like a slow machine. */
  sampleCapMs: 40,
  slowBy: 1.12,
  /** The average has to stay slow for this long before anything changes. */
  slowForMs: 400,
  /** Far over budget, take double steps. */
  hurryBy: 1.5,
  /** With GPU timing, step up only when this much of the budget is unused. */
  gpuHeadroom: 0.75,
  /** Then go at once to where the GPU would use this much of the budget, if its work followed the pixels alone. */
  gpuAim: 0.65,
  /** Without GPU timing, a display faster than 60 Hz shows headroom directly. */
  frameHeadroom: 0.8,
  /** After a change, wait for the average to reflect the new size: this long, but at least some frames. */
  settleMs: 750,
  settleFrames: 5,
  /** Without GPU timing, vsync hides headroom: after this long at full speed, try one step up. */
  probeMs: 4000,
  maxProbeMs: 64000,
};

/** Moves the resolution scale in small steps to hold 60 frames per second. */
export class DynamicResolution {
  scale: number;
  /** True for the one update that found frames still slow at the smallest scale. */
  isStarved = false;
  private average = TUNING.targetMs;
  private frames = 0;
  private sinceChangeMs = 0;
  private slowMs = 0;
  private steadyMs = 0;
  private probeMs = TUNING.probeMs;
  private probing = false;

  constructor(
    private min: number,
    private max: number,
    start = max,
  ) {
    this.scale = Math.min(max, Math.max(min, start));
  }

  setRange(min: number, max: number, start: number): void {
    this.min = min;
    this.max = max;
    this.scale = Math.min(max, Math.max(min, start));
    this.restart();
  }

  get isAtMax(): boolean {
    return this.scale === this.max;
  }

  /** Feed one frame. Returns true when `scale` changed. */
  update(frameMs: number, gpuMs: number | null): boolean {
    this.isStarved = false;
    const ms = gpuMs ?? frameMs;
    if (!(ms > 0) || frameMs > TUNING.ignoreAboveMs) return false;
    this.average += TUNING.blend * (Math.min(ms, TUNING.sampleCapMs) - this.average);
    this.frames++;
    this.sinceChangeMs += frameMs;
    if (this.frames < TUNING.settleFrames || this.sinceChangeMs < TUNING.settleMs) return false;
    const { targetMs, slowBy } = TUNING;
    if (this.average > targetMs * slowBy) {
      this.slowMs += frameMs;
      if (this.slowMs < TUNING.slowForMs) return false;
      if (this.probing) this.probeMs = Math.min(TUNING.maxProbeMs, this.probeMs * 2);
      this.probing = false;
      this.isStarved = this.scale === this.min;
      return this.move(-TUNING.step * (this.average > targetMs * TUNING.hurryBy ? 2 : 1));
    }
    this.slowMs = 0;
    const headroom = gpuMs === null ? TUNING.frameHeadroom : TUNING.gpuHeadroom;
    if (this.average < targetMs * headroom) return this.move(this.room(gpuMs));
    if (gpuMs !== null) return false;
    this.steadyMs += frameMs;
    if (this.steadyMs < this.probeMs) return false;
    this.probing = true;
    return this.move(TUNING.step);
  }

  /** How far up to go. Every change makes all targets anew, so one long way beats many short ones. */
  private room(gpuMs: number | null): number {
    if (gpuMs === null) return TUNING.step;
    const next = this.scale * Math.sqrt((TUNING.targetMs * TUNING.gpuAim) / this.average);
    return Math.max(1, Math.floor((next - this.scale) / TUNING.step)) * TUNING.step;
  }

  private move(delta: number): boolean {
    // Rounding keeps repeated steps from drifting off the 0.05 grid.
    const next = Math.round((this.scale + delta) * 1000) / 1000;
    const clamped = Math.min(this.max, Math.max(this.min, next));
    const changed = clamped !== this.scale;
    this.scale = clamped;
    this.restart();
    return changed;
  }

  private restart(): void {
    this.average = TUNING.targetMs;
    this.frames = 0;
    this.sinceChangeMs = 0;
    this.slowMs = 0;
    this.steadyMs = 0;
  }
}
