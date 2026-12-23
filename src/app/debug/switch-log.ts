import type { GameMode } from '@/contracts';

const TUNING = {
  /** Frames after the camera has settled that still count, because the new stage draws its first own picture then. */
  after: 10,
};

export type Report = (line: string) => void;

const sideOf = (mode: GameMode): 'flight' | 'system' | null => {
  if (mode === 'cruise') return 'flight';
  return mode === 'transit' || mode === 'finale' ? 'system' : null;
};

/**
 * Measures every switch between a star system and a flight, and reports the longest frame of each. Call it once per
 * frame with the true time since the last frame. Returns the last report.
 */
export function createSwitchLog(
  report: Report,
): (ms: number, mode: GameMode, isMoving: boolean) => string {
  let side: ReturnType<typeof sideOf> = null;
  let last = '';
  let frames = 0;
  let total = 0;
  let worst = 0;
  let left = 0;
  return (ms, mode, isMoving) => {
    const now = sideOf(mode);
    const isSwitch = now !== null && now !== side;
    if (isSwitch) {
      side = now;
      frames = 0;
      total = 0;
      worst = 0;
      left = TUNING.after;
      // This frame's time belongs to the menu before it. The work of the switch shows in the next one.
      return last;
    }
    if (left === 0) return last;
    frames++;
    total += ms;
    worst = Math.max(worst, ms);
    if (!isMoving) left--;
    if (left === 0) {
      last = `to the ${side}: longest frame ${Math.round(worst)} ms, ${frames} frames in ${(total / 1000).toFixed(1)} s`;
      report(`Solar Sling, switch ${last}`);
    }
    return last;
  };
}
