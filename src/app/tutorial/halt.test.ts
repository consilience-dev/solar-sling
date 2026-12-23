import { describe, expect, it } from 'vitest';
import { PAD } from '@/app/input/bindings';
import { type FlightInput, InputState, type SlingInput } from '@/app/input/state';
import type { Stop } from '@/ui/tutorial/model';
import { type Grip, Halt } from './halt';

const FRAME = 0.05;
const stop = (text: string, until: Stop['until']): Stop => ({
  text,
  speaker: 'pilot',
  subject: null,
  until,
});

/** A halt with the devices of the real game. */
function setUp(grip: Partial<Grip> = {}) {
  const devices = new InputState();
  const shown: (string | null)[] = [];
  const halt = new Halt((s) => shown.push(s?.text ?? null));
  const wait = (seconds: number) => {
    for (let t = 0; t < seconds; t += FRAME) halt.frame(FRAME, devices);
  };
  const tap = (code: string) => {
    devices.key(code, true);
    wait(FRAME);
    devices.key(code, false);
    wait(FRAME);
  };
  const pad = (...down: number[]) =>
    devices.pad(
      [0, 0, 0, 0],
      Array.from({ length: 16 }, (_, i) => down.includes(i)),
    );
  const begin = (...stops: Stop[]) =>
    halt.begin(stops, devices, { hasLine: true, isToggle: false, ...grip });
  const sling = (): SlingInput => {
    const out = { anchor: false, steer: 0, boost: false, reel: 0 };
    devices.readTransit(out);
    return out;
  };
  const flight = (): FlightInput => {
    const out = { yaw: 0, pitch: 0, boost: false, dodge: false };
    devices.readCruise(out);
    return out;
  };
  return { devices, shown, halt, wait, tap, pad, begin, sling, flight };
}

describe('a stop', () => {
  it('ends with a new press of its control, not with one that was already down', () => {
    const { devices, halt, wait, begin } = setUp();
    devices.key('Space', true);
    begin(stop('Dodge!', 'dodge'));
    wait(2);
    expect(halt.current?.text).toBe('Dodge!');
    devices.key('Space', false);
    wait(0.2);
    devices.key('Space', true);
    wait(0.1);
    expect(halt.current).toBeNull();
  });

  it('is not passed by a reflex', () => {
    const { halt, wait, tap, begin, devices } = setUp();
    begin(stop('Hold', 'anchor'));
    wait(0.1);
    tap('Space');
    wait(3);
    expect(halt.current, 'pressed and let go too soon').not.toBeNull();
    halt.clear();
    begin(stop('Hold', 'anchor'));
    wait(0.1);
    devices.key('Space', true);
    wait(0.1);
    expect(halt.current).not.toBeNull();
    wait(0.3);
    expect(halt.current, 'still held once it counts').toBeNull();
  });

  it('that waits for a button goes on when it is pressed', () => {
    const { devices, halt, wait, shown, begin } = setUp();
    begin(stop('one', 'next'), stop('two', 'next'));
    halt.next(devices);
    expect(halt.current?.text, 'too soon').toBe('one');
    wait(0.5);
    halt.next(devices);
    expect(halt.current?.text).toBe('two');
    wait(0.5);
    halt.next(devices);
    expect(shown).toEqual(['one', 'two', null]);
  });

  it('waits for the line to be let go', () => {
    const { devices, halt, wait, begin } = setUp();
    devices.key('Space', true);
    begin(stop('Let go', 'letGo'));
    wait(3);
    expect(halt.current).not.toBeNull();
    devices.key('Space', false);
    wait(0.1);
    expect(halt.current).toBeNull();
  });

  it('ends when the line was let go, taken again at once and let go once more', () => {
    const { devices, halt, wait, tap, begin } = setUp();
    devices.key('Space', true);
    begin(stop('Let go', 'letGo'));
    wait(0.1);
    devices.key('Space', false);
    wait(FRAME);
    tap('Space');
    wait(0.4);
    expect(halt.current).toBeNull();
  });

  it('is skipped with everything that belongs to it', () => {
    const { devices, halt, shown, begin } = setUp();
    begin(stop('one', 'next'), stop('two', 'next'));
    halt.skip(devices);
    expect(shown).toEqual(['one', null]);
  });

  it('asks for a fresh hold instead of a button while the ship hangs on the line', () => {
    const { devices, halt, begin } = setUp();
    devices.key('Space', true);
    begin(stop('Look', 'next'));
    expect(halt.current?.until).toBe('anchor');
  });

  it('keeps its button in flight, where the same key dodges', () => {
    const { devices, halt, begin } = setUp({ hasLine: false });
    devices.key('Space', true);
    begin(stop('Look', 'next'));
    expect(halt.current?.until).toBe('next');
  });

  it.each(['Space', 'mouse'])('two in a row end with two fresh holds of %s', (key) => {
    const { devices, halt, wait, begin } = setUp();
    const press = (isDown: boolean) =>
      key === 'mouse' ? devices.pointer(isDown, false) : devices.key(key, isDown);
    press(true);
    begin(stop('one', 'next'), stop('two', 'next'));
    for (const text of ['one', 'two']) {
      expect(halt.current).toMatchObject({ text, until: 'anchor' });
      wait(0.5);
      press(false);
      wait(0.1);
      press(true);
      wait(0.1);
    }
    expect(halt.current).toBeNull();
  });

  it('two in a row keep their button when a gamepad presses it', () => {
    const { devices, halt, wait, begin, pad, sling } = setUp();
    pad();
    begin(stop('one', 'next'), stop('two', 'next'));
    for (const text of ['one', 'two']) {
      wait(0.5);
      expect(halt.current).toMatchObject({ text, until: 'next' });
      pad(PAD.a);
      halt.next(devices);
      pad(PAD.a);
      if (text === 'one') {
        wait(0.1);
        pad();
      }
    }
    expect(halt.current).toBeNull();
    expect(sling().anchor, 'the press belonged to the button').toBe(false);
  });

  it('hands its own press to the ship, and no other', () => {
    const { halt, wait, tap, begin, devices, sling } = setUp();
    begin(stop('Hold', 'anchor'));
    wait(0.1);
    tap('ShiftLeft');
    devices.wheel(1);
    wait(0.5);
    devices.key('Space', true);
    wait(FRAME);
    devices.key('Space', false);
    expect(halt.current).toBeNull();
    expect(sling()).toEqual({ anchor: true, steer: 0, boost: false, reel: 0 });
  });

  it.each(['before', 'after'])(
    'does not dodge with the button that went on, seen %s the game',
    (order) => {
      const { devices, halt, wait, begin, pad, flight } = setUp({ hasLine: false });
      pad();
      begin(stop('Look', 'next'));
      wait(0.5);
      if (order === 'after') {
        pad(PAD.a);
        wait(FRAME);
      }
      halt.next(devices);
      pad(PAD.a);
      expect(halt.current).toBeNull();
      expect(flight().dodge).toBe(false);
      pad();
      flight();
      pad(PAD.a);
      expect(flight().dodge).toBe(true);
    },
  );

  it('about steering waits until the mouse moves, wherever it was', () => {
    const { devices, halt, wait, begin } = setUp({ hasLine: false });
    devices.mouseAt(0.6, 0.2);
    begin(stop('Steer', 'flightSteer'));
    wait(5);
    expect(halt.current).not.toBeNull();
    devices.mouseAt(0.4, 0.2);
    wait(0.1);
    expect(halt.current).toBeNull();
  });

  it('takes a press for letting go when one press holds on', () => {
    const { devices, halt, wait, tap, begin } = setUp({ isToggle: true });
    begin(stop('Let go', 'letGo'));
    wait(3);
    expect(halt.current).not.toBeNull();
    tap('Space');
    expect(halt.current).toBeNull();
    devices.key('Space', true);
    begin(stop('Look', 'next'));
    expect(halt.current?.until, 'nobody has to keep it down').toBe('next');
  });
});
