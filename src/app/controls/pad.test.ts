import { describe, expect, it } from 'vitest';
import { type PadPreset, padPreset } from './bindings';
import { aim, noHands, nothingHeld, type Pointing } from './input';
import { namesFor, type PadLike, PadReader, padTitle, stick } from './pad';

const commands = { keys: {}, pad: { 3: 'camera', 8: 'next', 9: 'again' }, shared: { 0: 'go' } };

const feel = { deadzone: 0.15, sensitivity: 1 };

interface Shape {
  axes?: number[];
  down?: number[];
  /** Travel of the right trigger. */
  trigger?: number;
  index?: number;
  mapping?: GamepadMappingType;
}

const pad = ({ axes = [0, 0], down = [], trigger = 0, index = 0, mapping = 'standard' }: Shape) =>
  ({
    axes,
    index,
    mapping,
    connected: true,
    id: `Pad ${index}`,
    buttons: Array.from({ length: 17 }, (_, i) => {
      const pressed = down.includes(i);
      return { pressed, touched: pressed, value: i === 7 ? trigger : Number(pressed) };
    }),
  }) satisfies PadLike;

/** What a controller that was seen before gives. */
function held(shape: Shape, preset: PadPreset = 'bumpers') {
  const reader = new PadReader(commands);
  const bound = padPreset(preset);
  reader.read([pad({})], feel, bound, nothingHeld());
  const out = nothingHeld();
  reader.read([pad(shape)], feel, bound, out);
  return out;
}

describe('stick', () => {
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

  it('pitches up when it is pulled back', () => {
    const level: Pointing = {
      engine: 'rocket',
      invertPitch: false,
      cameraRight: [1, 0, 0],
      cameraUp: [0, 1, 0],
    };
    expect(aim(held({ axes: [0, 1] }), level, noHands()).pitch).toBeCloseTo(1);
  });
});

describe('buttons', () => {
  it('roll each way on the bumpers while the stick still aims, and with the stick while it is pressed in', () => {
    expect(held({ axes: [1, 0], down: [4] })).toMatchObject({ x: 1, roll: -1 });
    expect(held({ axes: [1, 0], down: [5] })).toMatchObject({ x: 1, roll: 1 });
    expect(held({ axes: [1, 0], down: [10] })).toMatchObject({ x: 0, roll: 1 });
  });

  it('roll with the stick while LB is held in the other preset', () => {
    expect(held({ axes: [-1, 0], down: [4] }, 'free')).toMatchObject({ x: 0, roll: -1 });
    expect(held({ down: [5] }, 'free')).toMatchObject({ roll: 1 });
    expect(held({ down: [10] }, 'free')).toMatchObject({ roll: -1 });
  });

  it('slide free while X is held, in both presets', () => {
    for (const preset of ['bumpers', 'free'] as const)
      expect(held({ axes: [1, 0], down: [2] }, preset)).toMatchObject({
        x: 1,
        roll: 0,
        drift: true,
      });
    expect(held({ down: [0] }).drift).toBe(false);
  });

  it('goes back to the last ring with the D-pad down', () => {
    expect(held({ down: [13] })).toMatchObject({ back: true, reverse: 0, thrust: 0 });
    expect(held({}).back).toBe(false);
  });

  it('thrusts as far as the trigger is pulled, but for a little slack at the start', () => {
    const at = (trigger: number) => held({ trigger }).thrust;
    expect([at(0), at(0.04)]).toEqual([0, 0]);
    expect(at(0.1)).toBeGreaterThan(0);
    expect(at(0.1)).toBeLessThan(0.1);
    expect(at(0.525)).toBeCloseTo(0.5);
    expect(at(1)).toBe(1);
    expect(held({ trigger: 0.3, down: [1] }).thrust).toBe(1);
  });

  it('thrust on the right trigger or B, push back on the left, dodge on A, kick with the right stick', () => {
    expect(held({ down: [1] })).toMatchObject({ thrust: 1, boost: false });
    expect(held({ down: [6, 0] })).toMatchObject({
      thrust: 0,
      reverse: 1,
      dodge: true,
      boost: false,
    });
    expect(held({ down: [11] })).toMatchObject({ boost: true, reverse: 0 });
  });
});

describe('controller', () => {
  const bound = padPreset('bumpers');
  const read = (reader: PadReader, ...pads: Array<PadLike | null>) => {
    const out = nothingHeld();
    const fresh = reader.read(pads, feel, bound, out);
    return { out, fresh };
  };

  it('only wakes with its first press, and reports each later press once', () => {
    const reader = new PadReader(commands);
    expect(read(reader, pad({ down: [0] }))).toMatchObject({ fresh: [], out: { dodge: false } });
    expect(reader).toMatchObject({ name: 'Pad 0', active: true });
    read(reader, pad({}));
    expect(reader.active).toBe(false);
    expect(read(reader, pad({ down: [0] }))).toMatchObject({ fresh: [0], out: { dodge: true } });
    expect(read(reader, pad({ down: [0] })).fresh).toEqual([]);
    expect([...reader.codes]).toEqual(['pad0']);
  });

  it('does not dodge with the A that starts a flight, but keeps thrust that is held into it', () => {
    const reader = new PadReader(commands);
    read(reader, pad({}));
    read(reader, pad({ down: [0, 1] }));
    reader.spendCommands();
    expect(read(reader, pad({ down: [0, 1] })).out).toMatchObject({ dodge: false, thrust: 1 });
    read(reader, pad({ down: [1] }));
    expect(read(reader, pad({ down: [0, 1] })).out).toMatchObject({ dodge: true });
  });

  it('is not taken up by a worn stick', () => {
    const reader = new PadReader(commands);
    read(reader, pad({}));
    read(reader, pad({ axes: [0.2, 0.1] }));
    expect(reader.active).toBe(false);
    read(reader, pad({ axes: [0.7, 0] }));
    expect(reader.active).toBe(true);
  });

  it('looks around with the right stick, whose keenness is not that of the steering', () => {
    const reader = new PadReader(commands);
    const keen = { deadzone: 0.15, sensitivity: 2 };
    const out = nothingHeld();
    reader.read([pad({ axes: [0, 0, 0.575, -1] })], keen, bound, out);
    expect(reader.lookX).toBeCloseTo(0.5);
    expect(reader.lookY).toBeCloseTo(-1);
    expect(out).toEqual(nothingHeld());
    read(reader, null);
    expect([reader.lookX, reader.lookY]).toEqual([0, 0]);
  });

  it('changes to another controller when that one is pressed, and lets go when it is pulled out', () => {
    const reader = new PadReader(commands);
    read(reader, pad({}), pad({ index: 1 }));
    expect(reader.name).toBe('Pad 0');
    read(reader, pad({}), pad({ index: 1, down: [1] }));
    expect(reader.name).toBe('Pad 1');
    read(reader, pad({}), pad({ index: 1 }));
    expect(reader.name).toBe('Pad 1');
    read(reader, null, null);
    expect(reader.name).toBe('');
  });

  it('takes one with an unknown layout only once it is pressed', () => {
    const reader = new PadReader(commands);
    read(reader, pad({ mapping: '' }));
    expect(reader.name).toBe('');
    read(reader, pad({ mapping: '', down: [3] }));
    expect(reader).toMatchObject({ name: 'Pad 0', standard: false });
  });

  it('is named without the numbers around its name', () => {
    expect(padTitle('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 02fd)')).toBe(
      'Xbox Wireless Controller',
    );
    expect(padTitle('045e-02fd-Xbox Wireless Controller')).toBe('Xbox Wireless Controller');
    expect(padTitle('')).toBe('Controller');
  });

  it('is known as PlayStation by its maker or its name, and is Xbox otherwise', () => {
    for (const id of [
      'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)',
      '054c-0ce6-DualSense Wireless Controller',
      'PS4 Controller',
    ]) {
      expect(namesFor(id), id).toBe('playstation');
    }
    expect(namesFor('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e)')).toBe('xbox');
    expect(namesFor('Unknown Gamepad')).toBe('xbox');
  });
});

describe('which of several controllers is read', () => {
  it('goes over to the one whose stick is pushed, when another stands first in the list', () => {
    const reader = new PadReader(commands);
    const bound = padPreset('bumpers');
    const ghost = pad({ index: 0 });
    reader.read([ghost, pad({ index: 1 })], feel, bound, nothingHeld());
    const out = nothingHeld();
    reader.read([ghost, pad({ index: 1, axes: [0.9, 0] })], feel, bound, out);
    expect(reader.name).toBe('Pad 1');
    expect(out.x).toBeGreaterThan(0.5);
  });
});
