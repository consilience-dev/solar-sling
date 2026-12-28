import { describe, expect, it, vi } from 'vitest';
import { change, early } from './change.js';

const stage = (visible: boolean) => ({ s: { rest: vi.fn() }, human: { group: { visible } } });
const part = () => ({ leave: vi.fn() });

describe('the cut from one part to another', () => {
  it('shows him in his small ship, also after a shot that he is not in', () => {
    const all = stage(false);
    const ship = part();
    expect(change(null, ship, all)).toBe(ship);
    expect(all.human.group.visible).toBe(true);
    expect(all.s.rest).toHaveBeenCalledOnce();
  });

  it('lets the old part put everything back, but not when it goes on', () => {
    const [run, ship, all] = [part(), part(), stage(true)];
    change(run, run, all);
    expect(run.leave).not.toHaveBeenCalled();
    change(run, ship, all);
    expect(run.leave).toHaveBeenCalledOnce();
    change(ship, null, all);
    expect(ship.leave).toHaveBeenCalledOnce();
  });
});

describe('getting him ready before the cut', () => {
  it('puts the hallway back for the shot that is still shown', () => {
    const run = { ...part(), ahead: vi.fn() };
    early(run, '46', 0.3, true);
    expect(run.ahead).toHaveBeenCalledWith('46', 0.3);
    expect(run.leave).toHaveBeenCalledOnce();
  });

  it('keeps what it has made ready while nothing of ours is shown', () => {
    const ship = { ...part(), ahead: vi.fn() };
    early(ship, '57', 0.3, false);
    expect(ship.ahead).toHaveBeenCalledOnce();
    expect(ship.leave).not.toHaveBeenCalled();
    expect(() => early(part(), '30b', 0.3, false)).not.toThrow();
  });
});
