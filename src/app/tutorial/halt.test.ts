import { describe, expect, it } from 'vitest';
import type { Control, Stop } from '@/ui/tutorial/model';
import { Halt } from './halt';

const stop = (text: string, until: Stop['until']): Stop => ({
  text,
  speaker: 'pilot',
  subject: null,
  until,
});

function setUp() {
  const used = new Set<Control>();
  const devices = { asks: (c: Control) => used.has(c), reset: () => used.clear() };
  const shown: (string | null)[] = [];
  const halt = new Halt((s) => shown.push(s?.text ?? null));
  const wait = (seconds: number) => {
    for (let t = 0; t < seconds; t += 0.05) halt.frame(0.05, devices);
  };
  return { used, devices, shown, halt, wait };
}

describe('a stop', () => {
  it('ends with a new press of its control, not with one that was already down', () => {
    const { used, devices, halt, wait } = setUp();
    used.add('dodge');
    halt.begin([stop('Dodge!', 'dodge')], devices, false);
    wait(2);
    expect(halt.current?.text).toBe('Dodge!');
    used.clear();
    wait(0.2);
    used.add('dodge');
    wait(0.1);
    expect(halt.current).toBeNull();
  });

  it('is not passed by a reflex', () => {
    const { used, devices, halt, wait } = setUp();
    halt.begin([stop('Hold', 'anchor')], devices, true);
    wait(0.1);
    used.add('anchor');
    wait(0.1);
    expect(halt.current).not.toBeNull();
    wait(0.3);
    expect(halt.current, 'still held once it counts').toBeNull();
  });

  it('that waits for a button goes on when it is pressed', () => {
    const { devices, halt, wait, shown } = setUp();
    halt.begin([stop('one', 'next'), stop('two', 'next')], devices, true);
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
    const { used, devices, halt, wait } = setUp();
    used.add('anchor');
    halt.begin([stop('Let go', 'letGo')], devices, true);
    wait(3);
    expect(halt.current).not.toBeNull();
    used.clear();
    wait(0.1);
    expect(halt.current).toBeNull();
  });

  it('is skipped with everything that belongs to it', () => {
    const { devices, halt, shown } = setUp();
    halt.begin([stop('one', 'next'), stop('two', 'next')], devices, true);
    halt.skip(devices);
    expect(shown).toEqual(['one', null]);
  });

  it('asks for a fresh hold instead of a button while the ship hangs on the line', () => {
    const { used, devices, halt } = setUp();
    used.add('anchor');
    halt.begin([stop('Look', 'next')], devices, true);
    expect(halt.current?.until).toBe('anchor');
    halt.clear();
    halt.begin([stop('Look', 'next')], devices, false);
    expect(halt.current?.until, 'the same key dodges in flight').toBe('next');
  });
});
