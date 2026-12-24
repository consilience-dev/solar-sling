import type { QualityTier } from '@/contracts';
import { DynamicResolution } from './dynamicResolution';
import { TIERS } from './quality';

const TUNING = {
  order: ['low', 'medium', 'high', 'ultra'] as const satisfies readonly QualityTier[],
  /** Time constant of the average frame time. */
  averageMs: 500,
  ignoreAboveMs: 250,
  /** Back up one tier after this long with the GPU nearly idle. Doubles each time. */
  raiseAfterMs: 20_000,
  raiseBelowMs: 7,
  /** At the bottom with frames still this close to where they started, pixels were never the problem. */
  futileAbove: 0.85,
  /** Then full quality returns and stays for this long. Doubles each time. */
  holdMs: 600_000,
  /** Frames up to this long may be a browser capped at 30 per second, so the first try is resolution only. */
  cappedMs: 36,
  firstHoldMs: 30_000,
};

export type QualityChange = 'none' | 'resolution' | 'tier';

/**
 * Keeps the frame rate up: first the resolution moves within the tier's range, then the tier drops.
 * Never goes above the tier the player chose.
 */
export class AutoQuality {
  tier: QualityTier = 'high';
  private chosen: QualityTier = 'high';
  private start = 1;
  private display = 1;
  private readonly resolution = new DynamicResolution(1, 1);
  private average = 0;
  private slowestMs = 0;
  private idleMs = 0;
  private raiseAfterMs = TUNING.raiseAfterMs;
  private heldMs = 0;
  private holdMs = TUNING.holdMs;
  private hasTried = false;

  /** Not `isMeasured`: nothing tells whether the machine has room, so everything is drawn from the start. */
  constructor(private readonly isMeasured = true) {}

  /** Share of the world's own pixels that is drawn. */
  get scale(): number {
    return this.resolution.scale;
  }
  /** Pixels of the world for each CSS pixel. */
  get density(): number {
    return this.scale * this.ownDensity(this.tier);
  }
  get isLowered(): boolean {
    return this.tier !== this.chosen;
  }

  /** The display's pixels for each CSS pixel. */
  setDisplay(dpr: number): void {
    if (dpr === this.display) return;
    this.display = dpr;
    this.enter(this.tier, this.firstScale(this.tier));
  }

  /** A fine display starts as a plain one does and gets its pixels when the machine turns out to have room for them. */
  private firstScale(tier: QualityTier): number {
    return this.isMeasured ? Math.min(this.start, 1 / this.ownDensity(tier)) : this.start;
  }
  private ownDensity(tier: QualityTier): number {
    return Math.min(this.display, TIERS[tier].maxWorldDpr);
  }

  /** Start over from what the player chose. */
  choose(tier: QualityTier, resolutionScale: number): void {
    this.chosen = tier;
    this.start = resolutionScale;
    this.heldMs = 0;
    this.holdMs = TUNING.holdMs;
    this.hasTried = false;
    this.raiseAfterMs = TUNING.raiseAfterMs;
    this.restore();
  }

  update(frameMs: number, gpuMs: number | null): QualityChange {
    if (!(frameMs > 0) || frameMs > TUNING.ignoreAboveMs) return 'none';
    const blend = this.average > 0 ? 1 - Math.exp(-frameMs / TUNING.averageMs) : 1;
    this.average += blend * (frameMs - this.average);
    if (this.heldMs > 0) {
      this.heldMs -= frameMs;
      return 'none';
    }
    const before = this.scale;
    const changed = this.resolution.update(frameMs, gpuMs);
    if (changed && this.scale < before) this.slowestMs = Math.max(this.slowestMs, this.average);
    if (this.resolution.isStarved) return this.lower(gpuMs !== null);
    if (this.shouldRaise(frameMs, gpuMs)) return this.raise();
    return changed ? 'resolution' : 'none';
  }

  private lower(hasGpuTime: boolean): QualityChange {
    // GPU time already proves that pixels are the cost. Frame time may be capped by a power saver or the CPU.
    const isFutile = !hasGpuTime && this.average >= TUNING.futileAbove * this.slowestMs;
    if (isFutile && !this.hasTried && this.average < TUNING.cappedMs) {
      this.hasTried = true;
      this.heldMs = TUNING.firstHoldMs;
      return this.restore();
    }
    const next = TUNING.order[TUNING.order.indexOf(this.tier) - 1];
    if (next) return this.enter(next, this.density / this.ownDensity(next));
    if (!isFutile) return 'none';
    this.heldMs = this.holdMs;
    this.holdMs *= 2;
    return this.restore();
  }

  private shouldRaise(frameMs: number, gpuMs: number | null): boolean {
    const idle = gpuMs !== null && gpuMs < TUNING.raiseBelowMs;
    this.idleMs = this.isLowered && idle && this.resolution.isAtMax ? this.idleMs + frameMs : 0;
    return this.idleMs >= this.raiseAfterMs;
  }

  private raise(): QualityChange {
    this.raiseAfterMs *= 2;
    const next = TUNING.order[TUNING.order.indexOf(this.tier) + 1]!;
    return this.enter(next, 0);
  }

  private restore(): QualityChange {
    this.slowestMs = 0;
    this.average = 0;
    return this.enter(this.chosen, this.firstScale(this.chosen));
  }

  private enter(tier: QualityTier, scale: number): QualityChange {
    const { max } = TIERS[tier].resolution;
    const min = Math.min(max, TIERS[tier].resolution.min / Math.max(1, this.ownDensity(tier)));
    const isSame = tier === this.tier;
    this.tier = tier;
    this.idleMs = 0;
    this.resolution.setRange(min, max, scale);
    return isSame ? 'resolution' : 'tier';
  }
}
