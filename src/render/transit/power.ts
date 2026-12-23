import type { ReleasePreview, SystemSpec, TransitState } from '@/contracts';
import { C_SU } from '@/contracts';
import { clamp, smoothstep, tanh } from '@/core/dmath';
import type { StageFrame } from './stage';

const TUNING = {
  /** Angular speeds in rad/s where the spin starts to show as power, and where it is at its fullest. */
  slow: 0.8,
  full: 3.6,
  /** Seconds the level and the measured reel speed take to settle. */
  ease: 0.12,
  /** The trail shows this many seconds of flight, at most this many radians, and fades this fast once let go. */
  trailSeconds: 1.2,
  trailMax: 5.6,
  fadeSeconds: 0.3,
  /** Radians per second at which the streaks around the body turn, as a share of the ship's own speed. */
  swirl: 0.7,
  /** For a sim that has no combo or medals yet. */
  comboWindow: 1.2,
  medals: { bronze: 0.5, silver: 1, gold: 1.6 },
};

interface Medals {
  bronze: number;
  silver: number;
  gold: number;
}
/** Fields from contracts v7. They read as "none" until the sim fills them in. */
type Wound = TransitState & {
  windUp?: number;
  combo?: number;
  comboTimer?: number;
  dwEarned?: number;
  /** Best gain so far around each body. Only a better one counts toward the medal. */
  bodyBest?: ArrayLike<number>;
};
type WoundBalance = {
  transit: { comboWindow?: number };
  medals?: Medals;
};

/** Tether angular speed, rad/s. 0 in free flight. */
export function spinRate(s: TransitState): number {
  return (C_SU * tanh(s.tWRel)) / Math.max(s.tRadius, 1e-6);
}

/** Gain that earns each medal here, or null where there is none to earn (outposts and docks). */
export function medalGoals(s: TransitState): Medals | null {
  const spec: SystemSpec & { boostFactor?: number } = s.spec;
  const par = spec.dwPar * (spec.boostFactor ?? 1);
  if (spec.dock || par <= 0) return null;
  const m = (s.balance as WoundBalance).medals ?? TUNING.medals;
  return { bronze: m.bronze * par, silver: m.silver * par, gold: m.gold * par };
}

/** How hard the ship is being swung right now, eased for drawing. */
export class SpinPower {
  /** 0 at a gentle swing, 1 at full spin. */
  level = 0;
  windUp = 0;
  combo = 0;
  /** Share of the combo window left, 0..1. */
  comboLeft = 0;
  dwEarned = 0;
  /** What a release right now would add to `dwEarned`. */
  pending = 0;
  goals: Medals | null = null;

  /** The spiral behind the ship, around `body`. `sweep` radians long, growing by e^(shrink * angle). */
  body = -1;
  angle = 0;
  dir = 1;
  radius = 0;
  sweep = 0;
  shrink = 0;
  /** 1 while swinging, then fading. */
  glow = 0;
  /** Angle the streaks around the body have turned. */
  turned = 0;

  private flown = 0;
  private holding = false;

  reset(): void {
    this.level = 0;
    this.glow = 0;
    this.body = -1;
    this.holding = false;
  }

  /** `dt` is the sim time since the last frame. */
  update(
    prev: TransitState,
    curr: TransitState,
    f: StageFrame,
    preview: ReleasePreview | null,
    dt: number,
  ): void {
    const s: Wound = curr;
    const window = (s.balance as WoundBalance).transit.comboWindow ?? TUNING.comboWindow;
    this.windUp = f.tethered ? (s.windUp ?? 0) : 0;
    this.combo = s.combo ?? 0;
    this.comboLeft = clamp((s.comboTimer ?? 0) / window, 0, 1);
    this.dwEarned = s.dwEarned ?? 0;
    this.pending = preview ? Math.max(0, preview.dw - Math.max(0, s.bodyBest?.[s.tBody] ?? 0)) : 0;
    this.goals = medalGoals(s);

    const omega = f.tethered ? spinRate(s) : 0;
    const k = 1 - Math.exp(-dt / TUNING.ease);
    this.level += (smoothstep(TUNING.slow, TUNING.full, omega) - this.level) * k;
    if (!f.tethered) {
      this.holding = false;
      this.glow = Math.max(0, this.glow - dt / TUNING.fadeSeconds);
      return;
    }
    if (!this.holding || this.body !== s.tBody) {
      this.holding = true;
      this.flown = 0;
      this.shrink = 0;
    }
    const at = f.bodies[s.tBody]!;
    this.body = s.tBody;
    this.glow = 1;
    this.angle = Math.atan2(f.ship.y - at.y, f.ship.x - at.x);
    this.radius = f.distanceTo(s.tBody);
    this.dir = s.tDir;
    this.flown += omega * dt;
    this.turned += s.tDir * omega * TUNING.swirl * dt;
    this.sweep = Math.min(this.flown, omega * TUNING.trailSeconds, TUNING.trailMax);
    const ticks = curr.t - prev.t;
    const steady = prev.mode === curr.mode && prev.tBody === curr.tBody && ticks > 0;
    if (steady && omega > 0) {
      const reel = Math.log(prev.tRadius / Math.max(curr.tRadius, 1e-6)) / ticks;
      this.shrink += (reel / omega - this.shrink) * k;
    }
  }
}
