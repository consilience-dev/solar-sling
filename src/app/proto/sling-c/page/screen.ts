/** Fullscreen and a screen that stays awake. Both may be refused, and the game goes on without them. */

export const canFill = (): boolean => document.fullscreenEnabled === true;

export function toggleFullscreen(): void {
  try {
    const change = document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen();
    change.catch(() => {});
  } catch {
    // No such thing in this browser.
  }
}

/** Asking where the page's frame forbids it only fills the console. Not every browser can say. */
function mayLock(): boolean {
  const { featurePolicy } = document as {
    featurePolicy?: { allowsFeature(name: string): boolean };
  };
  return featurePolicy?.allowsFeature('screen-wake-lock') ?? true;
}

/** Nobody touches the keyboard while playing with a controller, so the screen would dim. */
export class Awake {
  private lock: WakeLockSentinel | null = null;
  private isWanted = false;

  constructor() {
    // The browser lets go of it whenever the page is hidden.
    document.addEventListener('visibilitychange', () => void this.settle());
  }

  want(isWanted: boolean): void {
    if (this.isWanted === isWanted || !mayLock()) return;
    this.isWanted = isWanted;
    void this.settle();
  }

  private async settle(): Promise<void> {
    try {
      if (!this.isWanted) {
        await this.lock?.release();
        this.lock = null;
      } else if (document.visibilityState === 'visible' && (!this.lock || this.lock.released))
        this.lock = (await navigator.wakeLock?.request('screen')) ?? null;
    } catch {
      this.lock = null;
    }
  }
}
