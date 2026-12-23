const TUNING = {
  /** Work done per frame at full frame rate, in milliseconds. */
  sliceMs: 6,
  /** On slow frames, the share of a frame's time that goes to painting. Else pictures would take many seconds. */
  share: 0.4,
  maxMs: 120,
};

/** How long to work in this frame, given how long the last one took. */
export const sliceFor = (frameMs: number): number =>
  Math.min(Math.max(frameMs * TUNING.share, TUNING.sliceMs), TUNING.maxMs);

/** Calls `step` a little in every frame until it returns false. Returns a way to stop it. */
export function inSlices(step: () => boolean): () => void {
  let last = performance.now();
  let frame = requestAnimationFrame(function slice() {
    const start = performance.now();
    const until = start + sliceFor(start - last);
    last = start;
    while (step()) {
      if (performance.now() < until) continue;
      frame = requestAnimationFrame(slice);
      return;
    }
  });
  return () => cancelAnimationFrame(frame);
}
