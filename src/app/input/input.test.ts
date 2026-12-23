import { describe, expect, it } from 'vitest';
import { type Bindings, DEFAULT_BINDINGS } from '@/ui/bindings/model';
import { type FlightInput, InputState, type SlingInput } from './state';
import { TapePlayer, TapeRecorder } from './tape';

/** Buttons in the browser's standard layout. */
const PAD = { a: 0, b: 1, x: 2, y: 3, rightShoulder: 5, rightTrigger: 7 };

const transit = (s: InputState): SlingInput => {
  const out = { anchor: false, steer: 0, boost: false, reel: 0 };
  s.readTransit(out);
  return out;
};
const cruise = (s: InputState, ticks = 1): FlightInput => {
  const out = { yaw: 0, pitch: 0, boost: false, dodge: false };
  for (let i = 0; i < ticks; i++) s.readCruise(out);
  return out;
};
const press = (...codes: string[]) => {
  const s = new InputState();
  for (const code of codes) s.key(code, true);
  return s;
};
const pad = (button: number) => {
  const pressed = Array(16).fill(false);
  pressed[button] = true;
  const s = new InputState();
  s.pad([0, 0], pressed);
  return s;
};

describe('Transit controls', () => {
  it.each([
    ['Space', { anchor: true }],
    ['KeyA', { steer: -1 }],
    ['ArrowLeft', { steer: -1 }],
    ['KeyD', { steer: 1 }],
    ['ArrowRight', { steer: 1 }],
    ['KeyW', { reel: 1, boost: false }],
    ['ArrowUp', { reel: 1 }],
    ['KeyS', { reel: -1 }],
    ['ArrowDown', { reel: -1 }],
    ['ShiftLeft', { boost: true }],
  ])('%s', (code, expected) => {
    expect(transit(press(code))).toEqual({
      anchor: false,
      steer: 0,
      boost: false,
      reel: 0,
      ...expected,
    });
  });

  it('cancels opposite keys', () => {
    expect(transit(press('KeyA', 'KeyD')).steer).toBe(0);
  });

  it('anchors with the mouse, a finger or gamepad A', () => {
    const mouse = new InputState();
    mouse.key('Mouse0', true);
    expect(transit(mouse).anchor).toBe(true);
    mouse.key('Mouse0', false);
    expect(transit(mouse).anchor).toBe(false);
    expect(transit(pad(PAD.a)).anchor).toBe(true);
  });

  it('boosts with gamepad X, the right trigger or a second finger', () => {
    expect(transit(pad(PAD.x)).boost).toBe(true);
    expect(transit(pad(PAD.rightTrigger)).boost).toBe(true);
    const touch = new InputState();
    touch.secondFinger();
    expect(transit(touch).boost).toBe(true);
    expect(transit(touch).boost).toBe(false);
  });

  it('counts a press that is over before the next tick', () => {
    const s = press('Space');
    s.key('Space', false);
    expect(transit(s).anchor).toBe(true);
    expect(transit(s).anchor).toBe(false);
  });

  it('forgets held keys on reset', () => {
    const s = press('Space', 'KeyA');
    s.reset();
    expect(transit(s)).toEqual({ anchor: false, steer: 0, boost: false, reel: 0 });
  });
});

describe('Cruise controls', () => {
  it.each([
    ['KeyA', 'yaw', -1],
    ['ArrowRight', 'yaw', 1],
    ['KeyW', 'pitch', 1],
    ['ArrowDown', 'pitch', -1],
  ] as const)('%s turns %s to %i when held', (code, axis, value) => {
    expect(cruise(press(code), 30)[axis]).toBe(value);
  });

  it('ramps keys: a tap nudges, 0.05 s is full deflection, and 0.025 s lets go', () => {
    const s = press('KeyD');
    expect(cruise(s).yaw).toBeCloseTo(1 / 6, 9);
    expect(cruise(s, 2).yaw).toBeCloseTo(0.5, 9);
    expect(cruise(s, 3).yaw).toBeCloseTo(1, 9);
    s.key('KeyD', false);
    expect(cruise(s, 1).yaw).toBeCloseTo(2 / 3, 9);
    expect(cruise(s, 2).yaw).toBeCloseTo(0, 9);
  });

  it('passes gamepad sticks through at once, with up as nose up', () => {
    const s = new InputState();
    s.pad([1, 0], []);
    expect(cruise(s).yaw).toBe(1);
    s.pad([0, -1], []);
    expect(cruise(s).pitch).toBe(1);
    s.options = { ...s.options, invertY: true };
    expect(cruise(s).pitch).toBe(-1);
    s.pad([0.1, 0.1], []);
    expect(cruise(s).yaw).toBe(0);
  });

  it('follows the mouse outside a dead zone, but only once it has moved', () => {
    const s = new InputState();
    expect(cruise(s).yaw).toBe(0);
    s.mouseAt(0.05, 0.05);
    expect(cruise(s)).toMatchObject({ yaw: 0, pitch: -0 });
    s.mouseAt(1.5, 0);
    expect(cruise(s).yaw).toBe(1);
    s.mouseAt(0, -0.4);
    expect(cruise(s).pitch).toBeGreaterThan(0.3);
  });

  it('keeps diagonals inside the unit circle', () => {
    const { yaw, pitch } = cruise(press('KeyD', 'KeyW'), 30);
    expect(Math.hypot(yaw, pitch)).toBeCloseTo(1, 12);
  });

  it('steers by dragging a finger', () => {
    const s = new InputState();
    s.finger(true);
    s.drag(45, 0);
    const input = cruise(s);
    expect(input.yaw).toBeCloseTo(0.5, 9);
    // Landing a finger to steer must not throw the ship aside.
    expect(input.dodge).toBe(false);
  });

  it('dodges at full deflection in the direction just pressed', () => {
    expect(cruise(press('KeyA', 'Space'))).toMatchObject({ yaw: -1, dodge: true });
    expect(cruise(pad(PAD.a)).dodge).toBe(true);
    expect(cruise(pad(PAD.rightShoulder)).dodge).toBe(true);
    const mouse = new InputState();
    mouse.key('Mouse0', true);
    expect(cruise(mouse).dodge).toBe(true);
    const touch = new InputState();
    touch.doubleTap(1);
    expect(cruise(touch)).toMatchObject({ yaw: 1, dodge: true });
    expect(cruise(touch).dodge).toBe(false);
  });

  it('always answers a dodge: no direction hops up, and a faint one counts in full', () => {
    const s = press('Space');
    expect(cruise(s)).toMatchObject({ yaw: 0, pitch: 1, dodge: true });
    // Still held on the next tick: the nose does not climb.
    const held = cruise(s);
    expect(Math.hypot(held.yaw, held.pitch)).toBe(0);
    expect(held.dodge).toBe(true);
    const inverted = press('Space');
    inverted.options = { ...inverted.options, invertY: true };
    expect(cruise(inverted).pitch).toBe(1);
    // A mouse just outside its dead zone asks for less than the 0.3 a dodge needs.
    const mouse = new InputState();
    mouse.mouseAt(0.2, 0);
    expect(cruise(mouse).yaw).toBeLessThan(0.3);
    mouse.key('Mouse0', true);
    const dodge = cruise(mouse);
    expect(dodge).toMatchObject({ yaw: 1, dodge: true });
    expect(dodge.pitch).toBeCloseTo(0, 12);
    expect(cruise(mouse).yaw).toBeLessThan(0.3);
  });

  it('reports the target cam key once', () => {
    const s = press('KeyC');
    expect(s.takeTargetCam()).toBe(true);
    expect(s.takeTargetCam()).toBe(false);
  });
});

describe('boost', () => {
  it('is on the same buttons in both modes', () => {
    for (const code of ['ShiftLeft', 'ShiftRight']) {
      expect(transit(press(code)).boost).toBe(true);
      expect(cruise(press(code))).toMatchObject({ boost: true, dodge: false });
    }
    for (const button of [PAD.b, PAD.x, PAD.rightTrigger]) {
      expect(transit(pad(button))).toMatchObject({ boost: true, anchor: false });
      expect(cruise(pad(button))).toMatchObject({ boost: true, dodge: false });
    }
    const mouse = new InputState();
    mouse.key('Mouse2', true);
    expect(transit(mouse)).toMatchObject({ boost: true, anchor: false });
    expect(cruise(mouse)).toMatchObject({ boost: true, dodge: false });
  });

  it('is never on the keys that reel or steer', () => {
    for (const code of ['KeyW', 'ArrowUp']) expect(transit(press(code)).boost).toBe(false);
  });
});

describe('tapes', () => {
  it('play back exactly what was recorded, and are run-length encoded', () => {
    const inputs = [0, 0, 1, 1, 1, 0].map((n) => ({
      anchor: n === 1,
      steer: n / 2,
      boost: false,
      reel: -n,
    }));
    const recorder = new TapeRecorder<SlingInput>();
    for (const input of inputs) recorder.push({ ...input });
    expect(recorder.tape.map((r) => r.ticks)).toEqual([2, 3, 1]);
    const player = new TapePlayer(recorder.tape);
    const out = { anchor: false, steer: 0, boost: false, reel: 0 };
    for (const input of inputs) {
      expect(player.read(out)).toBe(true);
      expect(out).toEqual(input);
    }
    expect(player.read(out)).toBe(false);
  });
});

describe('A gamepad button that closed a menu', () => {
  const held = Array.from({ length: 16 }, (_, i) => i === PAD.a);
  const none = held.map(() => false);

  it('does nothing in the flight until it is pressed again', () => {
    const s = new InputState();
    s.pad([], held);
    s.reset();
    expect(cruise(s).dodge).toBe(false);
    s.pad([], held);
    expect(cruise(s).dodge).toBe(false);
    s.pad([], none);
    s.pad([], held);
    expect(cruise(s).dodge).toBe(true);
  });

  it('does nothing either when the menu saw it before the game did', () => {
    const s = new InputState();
    s.pad([], none);
    s.reset();
    s.pad([], held);
    expect(transit(s).anchor).toBe(false);
  });
});

describe('The reel', () => {
  it('follows the right stick and a vertical drag', () => {
    const stick = new InputState();
    stick.pad([0, 0, 0, -1], []);
    expect(transit(stick).reel).toBe(1);
    const touch = new InputState();
    touch.finger(true);
    touch.drag(0, 45);
    expect(transit(touch)).toMatchObject({ anchor: true, reel: -0.5 });
  });

  it('runs for a moment per notch of the wheel', () => {
    const s = new InputState();
    s.wheel(1);
    expect(transit(s).reel).toBe(1);
    for (let i = 0; i < 30; i++) transit(s);
    expect(transit(s).reel).toBe(0);
    s.wheel(-1);
    expect(transit(s).reel).toBe(-1);
  });
});

it('uses up every kind of press that hurries a camera move, so that none acts on the next stage', () => {
  const s = new InputState();
  s.key('Mouse2', true);
  s.key('Mouse2', false);
  s.secondFinger();
  s.doubleTap(1);
  expect(s.takeSkip()).toBe(true);
  expect(s.takeSkip()).toBe(false);
  expect(transit(s).boost).toBe(false);
  expect(cruise(s).dodge).toBe(false);
});

describe('Remapped controls', () => {
  /** A state with one action changed on one device. */
  const remapped = (change: (bindings: Bindings) => void) => {
    const s = new InputState();
    const bindings = structuredClone(DEFAULT_BINDINGS);
    change(bindings);
    s.bindings = bindings;
    return s;
  };

  it('take a key, a mouse button, a controller button or a stick for any action', () => {
    const s = remapped(({ desk, pad: p }) => {
      desk.transit.anchor = ['KeyJ', 'Mouse3'];
      p.transit.anchor = ['Pad4', 'Axis2+'];
    });
    s.key('Space', true);
    s.pad([], [true]);
    expect(transit(s).anchor).toBe(false);
    for (const code of ['KeyJ', 'Mouse3']) {
      s.key(code, true);
      expect(transit(s).anchor).toBe(true);
      s.key(code, false);
      expect(transit(s).anchor).toBe(false);
    }
    s.pad([], [false, false, false, false, true]);
    expect(transit(s).anchor).toBe(true);
    s.pad([0, 0, 0.9, 0], []);
    s.pad([0, 0, 0.9, 0], [false, false, false, false, false]);
    expect(transit(s).anchor).toBe(true);
    s.pad([0, 0, 0, 0], [false, false, false, false, false]);
    transit(s);
    expect(transit(s).anchor).toBe(false);
  });

  it('steer with buttons, and with the other stick in proportion', () => {
    const s = remapped(({ pad: p }) => {
      p.cruise.left = ['Pad14'];
      p.cruise.right = ['Axis2+'];
    });
    const left = Array.from({ length: 16 }, (_, i) => i === 14);
    s.pad([0, 0, 0, 0], left);
    expect(cruise(s, 30).yaw).toBe(-1);
    s.reset();
    s.pad([1, 0, 0.59, 0], []);
    expect(cruise(s).yaw).toBeCloseTo(0.5, 9);
  });

  it('do anything with a notch of the wheel', () => {
    const s = remapped(({ desk }) => {
      desk.cruise.dodge = ['WheelUp'];
      desk.cruise.targetCam = ['WheelDown'];
    });
    s.wheel(1);
    expect(cruise(s).dodge).toBe(true);
    for (let i = 0; i < 30; i++) cruise(s);
    expect(cruise(s).dodge).toBe(false);
    s.wheel(-1);
    expect(s.takeTargetCam()).toBe(true);
  });

  it('follow the stick settings, and leave the mouse out when told to', () => {
    const s = new InputState();
    s.options = { ...s.options, stickDeadZone: 0, stickSensitivity: 2, mouseSteer: false };
    s.pad([0.25, 0], []);
    expect(cruise(s).yaw).toBeCloseTo(0.5, 9);
    s.pad([0.8, 0], []);
    expect(cruise(s).yaw).toBe(1);
    s.pad([0, 0], []);
    s.mouseAt(1, 0);
    expect(cruise(s).yaw).toBe(0);
    expect(s.asks('flightSteer')).toBe(false);
  });
});
