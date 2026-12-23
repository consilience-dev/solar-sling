const TUNING = {
  targetMs: 16.6,
  step: 0.05,
  /** Weight of the newest frame in the moving average. */
  blend: 0.08,
  /** Longer gaps are tab switches or loading, not slow rendering. */
  ignoreAboveMs: 250,
  slowBy: 1.12,
  /** With GPU timing, step up only when this much of the budget is unused. */
  gpuHeadroom: 0.75,
  /** Without GPU timing, a display faster than 60 Hz shows headroom directly. */
  frameHeadroom: 0.8,
  /** Frames to wait after a change, so the average reflects the new size. */
  settleFrames: 45,
  /** Without GPU timing, vsync hides headroom: after this long at full speed, try one step up. */
  probeMs: 4000,
  maxProbeMs: 64000,
};

/** Moves the resolution scale in small steps to hold 60 frames per second. */
export class DynamicResolution {
  scale: number;
  private average = TUNING.targetMs;
  private settle = TUNING.settleFrames;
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

  /** Feed one frame. Returns true when `scale` changed. */
  update(frameMs: number, gpuMs: number | null): boolean {
    const ms = gpuMs ?? frameMs;
    if (!(ms > 0) || frameMs > TUNING.ignoreAboveMs) return false;
    this.average += TUNING.blend * (ms - this.average);
    if (this.settle > 0) {
      this.settle--;
      return false;
    }
    const { targetMs, slowBy } = TUNING;
    if (this.average > targetMs * slowBy) {
      if (this.probing) this.probeMs = Math.min(TUNING.maxProbeMs, this.probeMs * 2);
      this.probing = false;
      return this.move(-TUNING.step);
    }
    const headroom = gpuMs === null ? TUNING.frameHeadroom : TUNING.gpuHeadroom;
    if (this.average < targetMs * headroom) return this.move(TUNING.step);
    if (gpuMs !== null) return false;
    this.steadyMs += frameMs;
    if (this.steadyMs < this.probeMs) return false;
    this.probing = true;
    return this.move(TUNING.step);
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
    this.settle = TUNING.settleFrames;
    this.steadyMs = 0;
  }
}
