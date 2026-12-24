import { describe, expect, it } from 'vitest';
import { DEFAULT_KEYS } from './bindings';
import { aim, heldFromKeys, isTouched, noHands, nothingHeld, type Pointing } from './input';

const level: Pointing = {
  engine: 'rocket',
  invertPitch: false,
  cameraRight: [1, 0, 0],
  cameraUp: [0, 1, 0],
};

const keys = (...codes: string[]) => heldFromKeys(new Set(codes), DEFAULT_KEYS, nothingHeld());

describe('keys', () => {
  it('throw the sling while its key is held', () => {
    expect(aim(keys('KeyV'), level, noHands()).sling).toBe(true);
    expect(aim(keys(), level, noHands()).sling).toBe(false);
  });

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
    expect(keys('Space')).toMatchObject({ thrust: 1, boost: false, dodge: false });
    expect(keys('ShiftRight')).toMatchObject({ thrust: 0, boost: true });
    expect(keys('KeyJ')).toMatchObject({ dodge: true });
    expect(keys('KeyF')).toMatchObject({ dodge: true });
    expect(keys('ControlLeft', 'ControlRight')).toEqual(nothingHeld());
  });
});

it('knows an idle hand from any key or stick', () => {
  expect(isTouched(nothingHeld())).toBe(false);
  for (const one of [{ x: -0.2 }, { thrust: 1 }, { drift: true }])
    expect(isTouched({ ...nothingHeld(), ...one })).toBe(true);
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
    // One that looks back along the course: its right is the leg's left. One that looks aside: along the leg.
    const back = aim(keys('KeyD'), { ...drive, cameraRight: [-1, 0, 0] }, noHands());
    expect(back).toMatchObject({ dirX: -1, dirZ: 0 });
    const aside = aim(keys('KeyD'), { ...drive, cameraRight: [0, 0, -1] }, noHands());
    expect(aside).toMatchObject({ dirX: 0, dirZ: -1 });
  });
});
