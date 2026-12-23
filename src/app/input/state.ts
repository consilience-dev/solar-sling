import type { CruiseInput, TransitInput } from '@/contracts';
import { DT } from '@/contracts';
import {
  type Bindings,
  type ControlOptions,
  codesAt,
  DEFAULT_BINDINGS,
  DEFAULT_OPTIONS,
  type Place,
  placesOf,
} from '@/ui/bindings/model';
import type { Control } from '@/ui/tutorial/model';

const TUNING = {
  /** Tilt from which a stick bound to a button's action counts as pressed. */
  stickPressed: 0.5,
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

const isAxis = (code: string) => code.startsWith('Axis');
const isWheel = (code: string) => code.startsWith('Wheel');
type Codes = readonly string[];

/** The codes of every action, keyboard, mouse and controller together. */
type Lookup = Record<`${Place['scope']}.${string}`, Codes>;
const lookUp = ({ desk, pad }: Bindings): Lookup =>
  Object.fromEntries(
    placesOf(DEFAULT_BINDINGS.desk).map((at) => [
      `${at.scope}.${at.action}`,
      [...codesAt(desk, at), ...codesAt(pad, at)],
    ]),
  );

/**
 * Raw device state and its mapping to simulation input. No DOM in here: `devices.ts` feeds it.
 * A press shorter than a tick still counts for one tick. The codes are those of `Bindings`.
 */
export class InputState {
  options: Readonly<ControlOptions> = DEFAULT_OPTIONS;

  private bound: Bindings = DEFAULT_BINDINGS;
  private codes: Lookup = lookUp(DEFAULT_BINDINGS);
  /** Keys and mouse buttons. */
  private readonly down = new Set<string>();
  private readonly tapped = new Set<string>();
  /** The first finger. */
  private touching = false;
  private touchTapped = false;
  private secondTapped = false;
  /** Side of a double tap, -1 or 1. It gives the dodge its direction for one tick. */
  private sideTapped = 0;
  private targetCamTapped = false;
  /** Seconds left from the notches of the mouse wheel, negative for notches down. */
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
  private readonly padDown = new Set<string>();
  private readonly padTapped = new Set<string>();
  /** Buttons held since before the last reset. They do nothing until they are let go. */
  private readonly padStale = new Set<string>();
  private isFirstPadRead = false;

  get bindings(): Bindings {
    return this.bound;
  }
  set bindings(bindings: Bindings) {
    this.bound = bindings;
    this.codes = lookUp(bindings);
  }

  /** A key or a mouse button. */
  key(code: string, isDown: boolean): void {
    if (!isDown) {
      this.down.delete(code);
      return;
    }
    this.down.add(code);
    this.tapped.add(code);
    this.noteTargetCam(code);
  }

  /** The first finger lands or leaves. */
  finger(isDown: boolean): void {
    this.touching = isDown;
    if (isDown) this.touchTapped = true;
    this.dragX = 0;
    this.dragY = 0;
  }

  secondFinger(): void {
    this.secondTapped = true;
  }

  /** One notch of the mouse wheel: 1 away from the player, -1 toward them. */
  wheel(direction: number): void {
    const sum = this.wheelLeft + direction * TUNING.wheelNotch;
    this.wheelLeft = Math.min(TUNING.wheelMax, Math.max(-TUNING.wheelMax, sum));
    this.noteTargetCam(direction > 0 ? 'WheelUp' : 'WheelDown');
  }

  doubleTap(side: -1 | 1): void {
    this.sideTapped = side;
  }

  /** True when a key, button or finger was pressed since the last call. The press is used up. */
  takeSkip(): boolean {
    const pressed =
      this.tapped.size > 0 ||
      this.touchTapped ||
      this.secondTapped ||
      this.sideTapped !== 0 ||
      [...this.padTapped].some((code) => !isAxis(code));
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
    pressed.forEach((isDown, i) => {
      this.padCode(`Pad${i}`, isDown);
    });
    axes.forEach((value, i) => {
      this.padCode(`Axis${i}+`, value > TUNING.stickPressed);
      this.padCode(`Axis${i}-`, value < -TUNING.stickPressed);
    });
    this.isFirstPadRead = false;
  }

  private padCode(code: string, isDown: boolean): void {
    if (!isDown) {
      this.padDown.delete(code);
      this.padStale.delete(code);
      return;
    }
    if (!this.padDown.has(code)) {
      if (this.isFirstPadRead) this.padStale.add(code);
      else {
        this.padTapped.add(code);
        this.noteTargetCam(code);
      }
    }
    this.padDown.add(code);
  }

  /** Forgets everything held. Called on mode changes and when the window loses focus. */
  reset(): void {
    this.down.clear();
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
    for (const code of this.padDown) this.padStale.add(code);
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
    for (const code of this.padTapped) this.padStale.add(code);
    // The interface may have seen the press before this class did.
    this.isFirstPadRead = true;
    this.dropTaps();
  }

  /** True while a control is in use or was tapped since the last tick. Uses nothing up. */
  asks(control: Control): boolean {
    const at = this.codes;
    const { mouse, mouseRest } = this;
    switch (control) {
      case 'anchor':
        return this.anchors();
      case 'dodge':
        return this.dodges();
      case 'boost':
        return this.boosts(at['transit.boost']) || this.boosts(at['cruise.boost']);
      case 'steer':
        return this.turn(at['transit.left'], at['transit.right']) !== 0;
      case 'reel':
        return (
          this.turn(at['transit.reelOut'], at['transit.reelIn']) !== 0 ||
          (this.touching && Math.abs(this.dragY) > TUNING.touchFullPx / 2)
        );
      case 'flightSteer':
        return (
          this.turn(at['cruise.left'], at['cruise.right']) !== 0 ||
          this.turn(at['cruise.down'], at['cruise.up']) !== 0 ||
          this.touching ||
          (this.options.mouseSteer &&
            mouse !== null &&
            Math.hypot(mouse.x - (mouseRest?.x ?? 0), mouse.y - (mouseRest?.y ?? 0)) >
              TUNING.mouseDeadZone)
        );
    }
  }

  readTransit(out: SlingInput): void {
    const at = this.codes;
    out.anchor = this.anchors();
    out.steer = this.turn(at['transit.left'], at['transit.right']);
    out.boost = this.boosts(at['transit.boost']);
    out.reel = this.turn(at['transit.reelOut'], at['transit.reelIn']);
    if (out.reel === 0 && this.touching) {
      const drag = -this.dragY / TUNING.touchFullPx;
      out.reel = Math.min(1, Math.max(-1, drag));
    }
    this.endTick();
    this.turnWheel();
  }

  readCruise(out: FlightInput): void {
    const at = this.codes;
    const dodge = this.dodges();
    const keyX = this.pressed(at['cruise.left'], at['cruise.right']);
    const keyY = this.pressed(at['cruise.down'], at['cruise.up']);
    this.keyYaw = rampKey(this.keyYaw, keyX);
    this.keyPitch = rampKey(this.keyPitch, keyY);
    // A dodge goes where the keys point, even when they were pressed this very moment.
    let yaw = (dodge ? keyX : this.keyYaw) || this.tilt(at['cruise.left'], at['cruise.right']);
    let pitch = (dodge ? keyY : this.keyPitch) || this.tilt(at['cruise.down'], at['cruise.up']);
    if (yaw === 0 && pitch === 0) {
      if (this.touching) {
        yaw = this.dragX / TUNING.touchFullPx;
        pitch = -this.dragY / TUNING.touchFullPx;
      } else if (this.mouse && this.options.mouseSteer) {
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
    out.pitch = pitch * scale * (this.options.invertY ? -1 : 1);
    if (isFreshDodge && size === 0) out.pitch = 1;
    out.boost = this.boosts(at['cruise.boost']);
    out.dodge = dodge;
    this.endTick();
    this.turnWheel();
  }

  private anchors(): boolean {
    return this.held(this.codes['transit.anchor']) || this.touching || this.touchTapped;
  }

  /** A finger on the screen steers. It dodges with a double tap. */
  private dodges(): boolean {
    return this.held(this.codes['cruise.dodge']) || this.sideTapped !== 0;
  }

  private boosts(codes: Codes | undefined): boolean {
    return this.held(codes) || this.secondTapped;
  }

  private noteTargetCam(code: string): void {
    if (this.codes['cruise.targetCam']?.includes(code)) this.targetCamTapped = true;
  }

  private endTick(): void {
    this.tapped.clear();
    this.padTapped.clear();
    this.touchTapped = false;
    this.secondTapped = false;
    this.sideTapped = 0;
  }

  private turnWheel(): void {
    const left = Math.max(0, Math.abs(this.wheelLeft) - DT);
    this.wheelLeft = Math.sign(this.wheelLeft) * left;
  }

  private held(codes: Codes | undefined): boolean {
    return codes?.some((code) => this.isOn(code)) === true;
  }

  private isOn(code: string): boolean {
    if (isWheel(code)) return code === 'WheelUp' ? this.wheelLeft > 0 : this.wheelLeft < 0;
    if (this.down.has(code) || this.tapped.has(code)) return true;
    return (this.padDown.has(code) || this.padTapped.has(code)) && !this.padStale.has(code);
  }

  /** Keys, buttons and the wheel first, then the sticks: -1 to 1. */
  private turn(negative: Codes | undefined, positive: Codes | undefined): number {
    return this.pressed(negative, positive) || this.tilt(negative, positive);
  }

  private pressed(negative: Codes | undefined, positive: Codes | undefined): number {
    const isOn = (code: string) => !isAxis(code) && this.isOn(code);
    return Number(positive?.some(isOn) === true) - Number(negative?.some(isOn) === true);
  }

  private tilt(negative: Codes | undefined, positive: Codes | undefined): number {
    return this.push(positive) - this.push(negative);
  }

  /** How far the sticks among these codes are pushed, 0 to 1. */
  private push(codes: Codes | undefined): number {
    const { stickDeadZone, stickSensitivity } = this.options;
    let most = 0;
    for (const code of codes ?? []) {
      if (!isAxis(code)) continue;
      const way = code.endsWith('+') ? 1 : -1;
      const value = (this.padAxes[Number.parseInt(code.slice(4), 10)] ?? 0) * way;
      if (value > 0) most = Math.max(most, applyDeadZone(value, stickDeadZone) * stickSensitivity);
    }
    return Math.min(1, most);
  }
}
