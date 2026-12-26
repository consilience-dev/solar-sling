import { describe, expect, it, vi } from 'vitest';
import { keepAsking } from './wake';

describe('a page that waits for a controller', () => {
  it('asks at once and again and again, listens too, and sees the one that comes late', () => {
    let pads: unknown[] = [null, null];
    const getGamepads = vi.fn(() => pads as Gamepad[]);
    const heard: string[] = [];
    let again = (): void => {};
    const seen = keepAsking(
      { getGamepads },
      (type) => heard.push(type),
      (ask) => {
        again = ask;
      },
    );
    expect(getGamepads).toHaveBeenCalledTimes(1);
    expect(heard).toEqual(['gamepadconnected', 'gamepaddisconnected']);
    expect(seen.state).toBe('none');
    pads = [null, { connected: true }];
    again();
    expect(seen.state).toBe('seen');
  });

  it('says so where the page may not have controllers', () => {
    const getGamepads = () => {
      throw new Error('refused');
    };
    expect(
      keepAsking(
        { getGamepads },
        () => {},
        () => {},
      ).state,
    ).toBe('blocked');
  });
});
