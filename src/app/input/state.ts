import type { CruiseInput, TransitInput } from '@/contracts';
import { DT } from '@/contracts';
import type { Control } from '@/ui/tutorial/model';
import { type Bindings, DEFAULT_BINDINGS, PAD } from './bindings';

const TUNING = {
  stickDeadZone: 0.18,
  /** Mouse offsets below this fraction of the half-height do not steer. */
  mouseDeadZone: 0.12,
  /** Mouse offset, as a fraction of the half-height, that gives full deflection. */
  mouseFull: 0.75,
  /** Touch drag in CSS pixels that gives full deflection. */
  touchFullPx: 90,
  /**
   * Seconds a key takes to reach full deflection in the flight mode, and to let go of it. Short, because
   * the simulation eases the turn itself (`cruise.steerResponse`): a longer ramp here smooths twice.
   */
  keyRise: 0.05,
  keyFall: 0.025,
  /** Seconds that one notch of the mouse wheel reels, and the most that can be stored up. */
  wheelNotch: 0.12,
  wheelMax: 0.5,
};

/** Moves `value` one tick toward `target`: a tap is a nudge, a held key is full deflection. */
export function rampKey(value: number, target: number): number {
  const isRising = Math.abs(target) > Math.abs(value) && target * value >= 0;
  const step = DT / (isRising ? TUNING.keyRise : TUNING.keyFall);
  return value < target ? Math.min(target, value + step) : Math.max(target, value - step);
}

/** TransitInput with the reel always filled in: 1 pulls the line in, -1 lets it out. */
export type SlingInput = TransitInput & { reel: number };

/** CruiseInput with the dodge always filled in. */
export type FlightInput = CruiseInput & { dodge: boolean };

/** Rescales so that output starts at 0 on the edge of the dead zone. */
export function applyDeadZone(value: number, dead: number, full = 1): number {
  const size = Math.abs(value);
  if (size <= dead) return 0;
  return Math.sign(value) * Math.min(1, (size - dead) / (full - dead));
}

/**
 * Raw device state and its mapping to simulation input. No DOM in here: `devices.ts` feeds it.
 * A press shorter than a tick still counts for one tick.
 */
export class InputState {
  bindings: Bindings = DEFAULT_BINDINGS;
  invertY = false;

  private readonly down = new Set<string>();
  private readonly tapped = new Set<string>();
  private primary = false;
  private primaryTapped = false;
  /** Like `primaryTapped`, but only for the mouse. */
  private clickTapped = false;
  private secondTapped = false;
  private secondary = false;
  private secondaryTapped = false;
  /** Side of a double tap, -1 or 1. It gives the dodge its direction for one tick. */
  private sideTapped = 0;
  private targetCamTapped = false;
  private touching = false;
  /** Seconds of reeling left from the mouse wheel, negative to let line out. */
  private wheelLeft = 0;
  private dragX = 0;
  private dragY = 0;
  /** Null until the mouse moves in the current mode, so keyboard players are not steered by a parked mouse. */
  private mouse: { x: number; y: number } | null = null;
  /** Where the mouse was when the game stopped, so that a parked mouse is not taken for steering. */
  private mouseRest: { x: number; y: number } | null = null;
  private keyYaw = 0;
  private keyPitch = 0;
  /** The dodge was down on the last flight tick, so only a fresh press is given a direction. */
  private dodgeHeld = false;
  private padAxes: readonly number[] = [];
  private readonly padDown = new Set<number>();
  private readonly padTapped = new Set<number>();
  /** Buttons held since before the last reset. They do nothing until they are let go. */
  private readonly padStale = new Set<number>();
  private isFirstPadRead = false;

  key(code: string, isDown: boolean): void {
    if (!isDown) {
      this.down.delete(code);
      return;
    }
    this.down.add(code);
    this.tapped.add(code);
    if (this.bindings.cruise.targetCam.includes(code)) this.targetCamTapped = true;
  }

  /** Mouse button or first finger. */
  pointer(isDown: boolean, touch: boolean): void {
    this.primary = isDown;
    if (isDown) this.primaryTapped = true;
    if (isDown && !touch) this.clickTapped = true;
    this.touching = isDown && touch;
    this.dragX = 0;
    this.dragY = 0;
  }

  secondFinger(): void {
    this.secondTapped = true;
  }

  /** Right mouse button. */
  secondaryButton(isDown: boolean): void {
    this.secondary = isDown;
    if (isDown) this.secondaryTapped = true;
  }

  /** One notch of the mouse wheel: 1 reels in, -1 lets line out. */
  wheel(direction: number): void {
    const sum = this.wheelLeft + direction * TUNING.wheelNotch;
    this.wheelLeft = Math.min(TUNING.wheelMax, Math.max(-TUNING.wheelMax, sum));
  }

  doubleTap(side: -1 | 1): void {
    this.sideTapped = side;
  }

  /** True when a key, button or finger was pressed since the last call. The press is used up. */
  takeSkip(): boolean {
    const pressed =
      this.tapped.size > 0 ||
      this.primaryTapped ||
      this.secondTapped ||
      this.secondaryTapped ||
      this.sideTapped !== 0 ||
      this.padTapped.size > 0;
    this.endTick();
    return pressed;
  }

  /** True once per press of the target cam toggle. */
  takeTargetCam(): boolean {
    const pressed = this.targetCamTapped;
    this.targetCamTapped = false;
    return pressed;
  }

  /** Finger travel since it landed, CSS pixels. */
  drag(dx: number, dy: number): void {
    this.dragX = dx;
    this.dragY = dy;
  }

  /** Mouse offset from the screen centre in units of half the screen height, y down. */
  mouseAt(x: number, y: number): void {
    this.mouse = { x, y };
    this.mouseRest ??= this.mouse;
  }

  pad(axes: readonly number[], pressed: readonly boolean[]): void {
    this.padAxes = axes;
    pressed.forEach((isDown, button) => {
      if (isDown && !this.padDown.has(button)) {
        if (this.isFirstPadRead) this.padStale.add(button);
        else {
          this.padTapped.add(button);
          if (button === PAD.y) this.targetCamTapped = true;
        }
      }
      if (isDown) this.padDown.add(button);
      else {
        this.padDown.delete(button);
        this.padStale.delete(button);
      }
    });
    this.isFirstPadRead = false;
  }

  /** Forgets everything held. Called on mode changes and when the window loses focus. */
  reset(): void {
    this.down.clear();
    this.primary = false;
    this.secondary = false;
    this.targetCamTapped = false;
    this.touching = false;
    this.wheelLeft = 0;
    this.mouse = null;
    this.mouseRest = null;
    this.keyYaw = 0;
    this.keyPitch = 0;
    this.dodgeHeld = false;
    this.padAxes = [];
    // The press that closed a menu is still held, and may not have been read yet.
    for (const button of this.padDown) this.padStale.add(button);
    this.isFirstPadRead = true;
    this.endTick();
  }

  /** The game stops here. From now on only a mouse that moves counts as steering. */
  beginStop(): void {
    this.mouseRest = this.mouse;
  }

  /** Forgets presses that nobody read. What is still held stays held. */
  dropTaps(): void {
    this.targetCamTapped = false;
    this.wheelLeft = 0;
    this.endTick();
    if (!this.dodges()) this.dodgeHeld = false;
  }

  /** The same for presses meant for a button on the screen: on a gamepad they also do nothing until let go. */
  swallowTaps(): void {
    for (const button of this.padTapped) this.padStale.add(button);
    // The interface may have seen the press before this class did.
    this.isFirstPadRead = true;
    this.dropTaps();
  }

  /** True while a control is in use or was tapped since the last tick. Uses nothing up. */
  asks(control: Control): boolean {
    const { transit, cruise } = this.bindings;
    const { mouse, mouseRest } = this;
    switch (control) {
      case 'anchor':
        return (
          this.held(transit.anchor) || this.primary || this.primaryTapped || this.button(PAD.a)
        );
      case 'dodge':
        return this.dodges();
      case 'boost':
        return this.boosts(transit.boost) || this.boosts(cruise.boost);
      case 'steer':
        return (this.axis(transit.left, transit.right) || this.stick(0)) !== 0;
      case 'reel':
        return (
          (this.axis(transit.reelOut, transit.reelIn) || this.stick(3) || this.wheelLeft) !== 0 ||
          (this.touching && Math.abs(this.dragY) > TUNING.touchFullPx / 2)
        );
      case 'flightSteer':
        return (
          (this.axis(cruise.left, cruise.right) ||
            this.axis(cruise.down, cruise.up) ||
            this.stick(0) ||
            this.stick(1)) !== 0 ||
          this.touching ||
          (mouse !== null &&
            Math.hypot(mouse.x - (mouseRest?.x ?? 0), mouse.y - (mouseRest?.y ?? 0)) >
              TUNING.mouseDeadZone)
        );
    }
  }

  readTransit(out: SlingInput): void {
    const keys = this.bindings.transit;
    out.anchor = this.held(keys.anchor) || this.primary || this.primaryTapped || this.button(PAD.a);
    out.steer = this.axis(keys.left, keys.right) || this.stick(0);
    out.boost = this.boosts(keys.boost);
    out.reel = this.reel();
    this.endTick();
  }

  /** Keys, then the right stick, then a finger dragged up or down, then the wheel. */
  private reel(): number {
    const keys = this.bindings.transit;
    const direct = this.axis(keys.reelOut, keys.reelIn) || -this.stick(3);
    if (direct !== 0) return direct;
    if (this.touching) {
      const drag = -this.dragY / TUNING.touchFullPx;
      return Math.min(1, Math.max(-1, drag));
    }
    const side = Math.sign(this.wheelLeft);
    this.wheelLeft = side * Math.max(0, Math.abs(this.wheelLeft) - DT);
    return side;
  }

  readCruise(out: FlightInput): void {
    const keys = this.bindings.cruise;
    const dodge = this.dodges();
    const keyX = this.axis(keys.left, keys.right);
    const keyY = this.axis(keys.down, keys.up);
    this.keyYaw = rampKey(this.keyYaw, keyX);
    this.keyPitch = rampKey(this.keyPitch, keyY);
    // A dodge goes where the keys point, even when they were pressed this very moment.
    let yaw = (dodge ? keyX : this.keyYaw) || this.stick(0);
    let pitch = (dodge ? keyY : this.keyPitch) || -this.stick(1);
    if (yaw === 0 && pitch === 0) {
      if (this.touching) {
        yaw = this.dragX / TUNING.touchFullPx;
        pitch = -this.dragY / TUNING.touchFullPx;
      } else if (this.mouse) {
        yaw = applyDeadZone(this.mouse.x, TUNING.mouseDeadZone, TUNING.mouseFull);
        pitch = -applyDeadZone(this.mouse.y, TUNING.mouseDeadZone, TUNING.mouseFull);
      }
    }
    if (this.sideTapped !== 0) {
      yaw = this.sideTapped;
      pitch = 0;
    }
    const size = Math.hypot(yaw, pitch);
    // A fresh dodge always answers: a faint direction counts in full, and none at all hops up.
    const isFreshDodge = dodge && !this.dodgeHeld;
    this.dodgeHeld = dodge;
    const scale = size > 1 || (isFreshDodge && size > 0) ? 1 / size : 1;
    out.yaw = yaw * scale;
    out.pitch = pitch * scale * (this.invertY ? -1 : 1);
    if (isFreshDodge && size === 0) out.pitch = 1;
    out.boost = this.boosts(keys.boost);
    out.dodge = dodge;
    this.endTick();
  }

  private dodges(): boolean {
    return (
      this.held(this.bindings.cruise.dodge) ||
      // A finger on the screen steers. It dodges with a double tap.
      (this.primary && !this.touching) ||
      this.clickTapped ||
      this.sideTapped !== 0 ||
      this.button(PAD.a) ||
      this.button(PAD.rightShoulder)
    );
  }

  /** Boost is on the same buttons in both modes: the keys, the second finger, the right mouse button, B, X, RT. */
  private boosts(keys: readonly string[]): boolean {
    return (
      this.held(keys) ||
      this.secondTapped ||
      this.secondary ||
      this.secondaryTapped ||
      this.button(PAD.b) ||
      this.button(PAD.x) ||
      this.button(PAD.rightTrigger)
    );
  }

  private endTick(): void {
    this.tapped.clear();
    this.padTapped.clear();
    this.primaryTapped = false;
    this.clickTapped = false;
    this.secondTapped = false;
    this.secondaryTapped = false;
    this.sideTapped = 0;
  }

  private held(codes: readonly string[]): boolean {
    return codes.some((code) => this.down.has(code) || this.tapped.has(code));
  }

  private button(index: number): boolean {
    if (this.padStale.has(index)) return false;
    return this.padDown.has(index) || this.padTapped.has(index);
  }

  private axis(negative: readonly string[], positive: readonly string[]): number {
    return Number(this.held(positive)) - Number(this.held(negative));
  }

  private stick(index: number): number {
    return applyDeadZone(this.padAxes[index] ?? 0, TUNING.stickDeadZone);
  }
}
