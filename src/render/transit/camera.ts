import { OrthographicCamera } from 'three';
import { clamp, lerp } from '@/core/dmath';

const TUNING = {
  viewSlow: 110,
  viewFast: 190,
  /** Look-ahead as a share of the view height, when free and when swinging. */
  lookAhead: 0.3,
  lookAheadTethered: 0.08,
  smoothTime: 0.25,
  zoomTime: 0.4,
  /** Space kept around a tethered ring, as a multiple of its radius. */
  ringMargin: 1.12,
  /** A hold brings the camera in until the ring fills this share of the view height. */
  ringFill: 0.45,
  /** With another body to go to, both rings fit instead, with this margin and up to this view height. */
  pairMargin: 1.08,
  pairMax: 300,
  /** Shares of the view height that the display covers at the top and the bottom. */
  panelTop: 0.18,
  panelBottom: 0.13,
  /** How much closer still it comes at full spin, and how far a full-strength release throws it back. */
  pushIn: 0.12,
  punch: 1.3,
  /** Share of the half view the ship must stay inside of, so it never slides under the HUD. */
  safeArea: 0.8,
  height: 600,
  far: 1400,
  shakeSu: 2.4,
  shakeDecay: 3.2,
  shakeRates: [71, 113, 89, 131] as const,
  maxDt: 0.1,
  /** A window can be zero pixels wide for a moment. */
  minAspect: 0.1,
};

/** Critically damped spring, exact for any step size. */
export class Spring {
  value = 0;
  velocity = 0;
  constructor(private readonly time: number) {}
  snap(value: number): void {
    this.value = value;
    this.velocity = 0;
  }
  step(target: number, dt: number): number {
    const k = 2 / this.time;
    const x = this.value - target;
    const c = this.velocity + k * x;
    const decay = Math.exp(-k * dt);
    this.value = target + (x + c * dt) * decay;
    this.velocity = (c - k * (x + c * dt)) * decay;
    return this.value;
  }
}

export interface CameraFollow {
  x: number;
  y: number;
  /** Ship velocity, beta units. */
  vx: number;
  vy: number;
  /**
   * The body being swung around with its velocity in beta units, or null in free flight.
   * `spin` is 0..1: how close the camera leans in.
   */
  tether: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    ring: number;
    id: number;
    spin: number;
    /** Speed at the grab. The speed of letting go swings up and down every turn, and the zoom must not. */
    beta: number;
    /** Where the next swing is, to aim at while holding on. */
    next: { x: number; y: number; ring: number } | null;
  } | null;
}

/** The view height and the centre, relative to the held body, that show its ring and the next one. */
export function framePair(
  t: NonNullable<CameraFollow['tether']>,
  next: { x: number; y: number; ring: number },
  aspect: number,
): { height: number; x: number; y: number } {
  const x0 = Math.min(-t.ring, next.x - t.x - next.ring);
  const x1 = Math.max(t.ring, next.x - t.x + next.ring);
  const y0 = Math.min(-t.ring, next.y - t.y - next.ring);
  const y1 = Math.max(t.ring, next.y - t.y + next.ring);
  const least = targetViewHeight(t.beta, t.ring, aspect);
  const open = 1 - TUNING.panelTop - TUNING.panelBottom;
  const fit = Math.max((y1 - y0) / open, (x1 - x0) / aspect) * TUNING.pairMargin;
  const height = Math.max(least, Math.min(fit, TUNING.pairMax));
  // Too far apart to fit: the held ring stays whole and the next one shows as much as it can.
  const roomX = Math.max(0, 0.5 * height * aspect - t.ring * TUNING.ringMargin);
  const most = t.ring * TUNING.ringMargin;
  const up = Math.max(0, (0.5 - TUNING.panelBottom) * height - most);
  const down = Math.max(0, (0.5 - TUNING.panelTop) * height - most);
  const middle = (y0 + y1) / 2 + ((TUNING.panelTop - TUNING.panelBottom) / 2) * height;
  return { height, x: clamp((x0 + x1) / 2, -roomX, roomX), y: clamp(middle, -down, up) };
}

/** View height that shows everything the ship needs, before smoothing. */
export function targetViewHeight(beta: number, ring: number, aspect: number): number {
  const base = lerp(TUNING.viewSlow, TUNING.viewFast, clamp(beta, 0, 1));
  if (ring <= 0) return base;
  const room = (0.5 - TUNING.lookAheadTethered) * Math.min(1, aspect);
  const close = Math.min(base, (2 * ring) / TUNING.ringFill);
  return Math.max(close, (ring * TUNING.ringMargin) / room);
}

/**
 * Follows the ship in free flight and the anchor body during a swing: chasing the circling ship itself
 * would make the whole sky wobble. Every hand-over starts from where the camera already is and how
 * fast it moves, and the difference then decays, so there is no lag in steady flight and never a jump.
 */
export class TransitCamera {
  readonly camera = new OrthographicCamera(-1, 1, 1, -1, 1, TUNING.far);
  viewHeight = TUNING.viewSlow;
  private aspect = 16 / 9;
  private readonly offX = new Spring(TUNING.smoothTime);
  private readonly offY = new Spring(TUNING.smoothTime);
  private readonly aheadX = new Spring(TUNING.smoothTime);
  private readonly aheadY = new Spring(TUNING.smoothTime);
  private readonly zoom = new Spring(TUNING.zoomTime);
  private anchorX = 0;
  private anchorY = 0;
  private anchorVx = 0;
  private anchorVy = 0;
  private anchorId = -1;
  private fresh = true;
  private trauma = 0;

  constructor(private readonly suPerBeta: number) {
    this.camera.position.z = TUNING.height;
  }

  /** The next update jumps straight to its target. */
  reset(): void {
    this.fresh = true;
    this.trauma = 0;
  }
  resize(aspect: number): void {
    this.aspect = Math.max(aspect, TUNING.minAspect);
    this.project();
  }
  /** A jolt outward as the ship is let go, 0..1. */
  punch(strength: number): void {
    this.zoom.velocity += TUNING.punch * strength;
  }
  addShake(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  /**
   * `dtRaw` is wall time. `simDt` is how far the sim moved in it: the game clock can run several times
   * faster, and whatever is tied to the motion of the ship and the bodies has to keep up with that.
   */
  update(f: CameraFollow, dtRaw: number, time: number, shake: number, simDt = dtRaw): void {
    const dt = Math.min(dtRaw, TUNING.maxDt);
    const flown = Math.min(simDt, TUNING.maxDt);
    const { tether } = f;
    const beta = Math.hypot(f.vx, f.vy);
    const pair = tether?.next ? framePair(tether, tether.next, this.aspect) : null;
    const height =
      pair?.height ??
      targetViewHeight(tether?.beta ?? beta, tether?.ring ?? 0, this.aspect) *
        (1 - TUNING.pushIn * (tether?.spin ?? 0));
    const id = tether?.id ?? -1;
    const src = tether ?? f;

    if (this.fresh) this.zoom.snap(Math.log(height));
    this.viewHeight = Math.exp(this.zoom.step(Math.log(height), dt));

    const share = tether ? TUNING.lookAheadTethered * Math.min(1, this.aspect) : TUNING.lookAhead;
    const reach = share * this.viewHeight;
    // Tall screens: do not look so far sideways that the ship leaves the picture.
    const reachX = Math.min(reach, 0.5 * TUNING.safeArea * this.aspect * this.viewHeight);
    const ax = pair ? pair.x : beta > 0 ? (f.vx / beta) * reachX : 0;
    const ay = pair ? pair.y : beta > 0 ? (f.vy / beta) * reach : 0;

    if (this.fresh) {
      this.aheadX.snap(ax);
      this.aheadY.snap(ay);
      this.offX.snap(0);
      this.offY.snap(0);
      this.fresh = false;
    } else if (id !== this.anchorId) {
      // Both anchors as of the previous frame; the springs below then move on by the same time.
      const k = this.suPerBeta;
      this.offX.value += this.anchorX - (src.x - src.vx * k * flown);
      this.offY.value += this.anchorY - (src.y - src.vy * k * flown);
      this.offX.velocity += this.anchorVx - src.vx * k;
      this.offY.velocity += this.anchorVy - src.vy * k;
    }
    // A stopped game clock must not leave the camera halfway to the ship.
    const settle = Math.max(flown, dt);
    this.anchorId = id;
    this.anchorX = src.x;
    this.anchorY = src.y;
    this.anchorVx = src.vx * this.suPerBeta;
    this.anchorVy = src.vy * this.suPerBeta;

    let x = src.x + this.offX.step(0, settle) + this.aheadX.step(ax, dt);
    let y = src.y + this.offY.step(0, settle) + this.aheadY.step(ay, dt);

    this.trauma = Math.max(0, this.trauma - TUNING.shakeDecay * dt * Math.max(this.trauma, 0.2));
    const kick = this.trauma * this.trauma * shake * TUNING.shakeSu;
    if (kick > 0) {
      const [a, b, c, d] = TUNING.shakeRates;
      x += kick * 0.5 * (Math.sin(time * a) + Math.sin(time * b + 1));
      y += kick * 0.5 * (Math.sin(time * c + 2) + Math.sin(time * d + 3));
    }
    this.camera.position.set(x, y, TUNING.height);
    this.project();
  }

  private project(): void {
    const h = this.viewHeight / 2;
    const c = this.camera;
    c.top = h;
    c.bottom = -h;
    c.right = h * this.aspect;
    c.left = -c.right;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }
}
