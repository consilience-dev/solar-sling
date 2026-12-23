import { describe, expect, it } from 'vitest';
import { DEFAULT_KEYS, DEFAULT_PAD } from './bindings';
import { addPad, aim, heldFromKeys, noHands, nothingHeld, type Pointing, stick } from './input';

const level: Pointing = {
  engine: 'rocket',
  invertPitch: false,
  cameraRight: [1, 0, 0],
  cameraUp: [0, 1, 0],
};

const keys = (...codes: string[]) => heldFromKeys(new Set(codes), DEFAULT_KEYS, nothingHeld());

describe('keys', () => {
  it('reads W A S D and the arrows as the same directions', () => {
    expect(keys('KeyW')).toMatchObject({ x: 0, y: 1 });
    expect(keys('ArrowUp')).toMatchObject({ x: 0, y: 1 });
    expect(keys('KeyA', 'KeyS')).toMatchObject({ x: -1, y: -1 });
    expect(keys('ArrowRight')).toMatchObject({ x: 1, y: 0 });
  });

  it('cancels opposite keys', () => {
    expect(keys('KeyA', 'ArrowRight')).toMatchObject({ x: 0 });
    expect(keys('KeyQ', 'KeyE')).toMatchObject({ roll: 0 });
  });

  it('has thrust on Space, boost on either Shift and the dodge on F or J, never on Ctrl', () => {
    expect(keys('Space')).toMatchObject({ thrust: true, boost: false, dodge: false });
    expect(keys('ShiftRight')).toMatchObject({ thrust: false, boost: true });
    expect(keys('KeyJ')).toMatchObject({ dodge: true });
    expect(keys('KeyF')).toMatchObject({ dodge: true });
    expect(keys('ControlLeft', 'ControlRight')).toEqual(nothingHeld());
  });
});

describe('Rocket League pointing', () => {
  it('lifts the nose when the stick is pulled back, and the dodge goes the way the nose is sent', () => {
    const hands = aim(keys('KeyS'), level, noHands());
    expect(hands).toMatchObject({ pitch: 1, yaw: 0, dirX: 0, dirY: 1, engine: 'rocket' });
    expect(aim(keys('KeyW'), level, noHands())).toMatchObject({ pitch: -1, dirY: -1 });
  });

  it('turns it round when pitch is inverted', () => {
    const hands = aim(keys('KeyW'), { ...level, invertPitch: true }, noHands());
    expect(hands).toMatchObject({ pitch: 1, dirY: 1 });
  });

  it('yaws with A and D and rolls with Q and E', () => {
    expect(aim(keys('KeyD', 'KeyQ'), level, noHands())).toMatchObject({
      yaw: 1,
      roll: -1,
      dirX: 1,
      dirY: 0,
    });
  });
});

describe('gravity drive', () => {
  const drive: Pointing = { ...level, engine: 'drive' };

  it('takes the keys as the direction itself and turns nothing', () => {
    const hands = aim(keys('KeyW', 'KeyA', 'KeyE'), drive, noHands());
    expect(hands).toMatchObject({ pitch: 0, yaw: 0, roll: 0, dirX: -1, dirY: 1, engine: 'drive' });
  });

  it('follows the camera, so that left is left on screen', () => {
    // A camera rolled a quarter turn: its right is the leg's up, its up is the leg's left.
    const rolled: Pointing = { ...drive, cameraRight: [0, 1, 0], cameraUp: [-1, 0, 0] };
    const hands = aim(keys('KeyD'), rolled, noHands());
    expect(hands.dirX).toBeCloseTo(0);
    expect(hands.dirY).toBeCloseTo(1);
  });
});

describe('controller', () => {
  const button = (pressed: boolean, value = pressed ? 1 : 0) => ({
    pressed,
    value,
    touched: pressed,
  });
  const pad = (axes: number[], down: number[] = [], trigger = 0) => ({
    axes,
    buttons: Array.from({ length: 10 }, (_, i) =>
      i === 7 ? button(false, trigger) : button(down.includes(i)),
    ),
  });

  const feel = { deadzone: 0.15, sensitivity: 1 };

  it('ignores a resting stick and still reaches full travel', () => {
    expect(stick(0.1, feel)).toBe(0);
    expect(stick(-1, feel)).toBeCloseTo(-1);
    expect(stick(0.575, feel)).toBeCloseTo(0.5);
  });

  it('follows the dead zone and sensitivity it is given', () => {
    expect(stick(0.1, { deadzone: 0.05, sensitivity: 1 })).toBeGreaterThan(0);
    expect(stick(0.575, { deadzone: 0.15, sensitivity: 2 })).toBeCloseTo(1);
    expect(stick(-0.3625, { deadzone: 0.15, sensitivity: 2 })).toBeCloseTo(-0.5);
  });

  it('pitches up when the stick is pulled back', () => {
    const held = addPad(pad([0, 1]), feel, DEFAULT_PAD, nothingHeld());
    expect(aim(held, level, noHands()).pitch).toBeCloseTo(1);
  });

  it('rolls with the stick while LB is held, and with LT and RB on their own', () => {
    expect(addPad(pad([1, 0], [4]), feel, DEFAULT_PAD, nothingHeld())).toMatchObject({
      x: 0,
      roll: 1,
    });
    expect(addPad(pad([0, 0], [6]), feel, DEFAULT_PAD, nothingHeld())).toMatchObject({
      x: 0,
      roll: -1,
    });
    expect(addPad(pad([1, 0], [5]), feel, DEFAULT_PAD, nothingHeld())).toMatchObject({
      x: 1,
      roll: 1,
    });
  });

  it('thrusts on the right trigger, boosts on B and dodges on A', () => {
    expect(addPad(pad([0, 0], [], 0.8), feel, DEFAULT_PAD, nothingHeld())).toMatchObject({
      thrust: true,
    });
    expect(addPad(pad([0, 0], [], 0.1), feel, DEFAULT_PAD, nothingHeld())).toMatchObject({
      thrust: false,
    });
    expect(addPad(pad([0, 0], [1, 0]), feel, DEFAULT_PAD, nothingHeld())).toMatchObject({
      boost: true,
      dodge: true,
    });
  });
});
