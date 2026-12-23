// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type Mounted, mountForTest } from '../test-utils';
import { pushPickup } from '../toasts/queue';
import { createMockTutorial } from '../tutorial/mock';
import type { PanelName } from '../tutorial/model';
import { arcPath } from './ship-gauges';

let ui: Mounted;
afterEach(() => {
  vi.useRealTimers();
  ui.unmount();
});

async function fly(shown: PanelName[] | null = null) {
  ui = await mountForTest((s) => {
    s.mode.value = 'transit';
    s.hud.value = { ...s.hud.value, fuel: 60, maxFuel: 100, boost: 1, maxBoost: 3 };
    s.tutorial = createMockTutorial();
    s.tutorial.shown.value = shown && new Set(shown);
    s.tutorial.ship.value = { x: 0.5, y: 0.25, r: 0.03 };
  });
}
const has = (selector: string) => ui.root.querySelector(selector) !== null;

describe('beside the ship', () => {
  it('stand fuel and boost, and no longer in the corner', async () => {
    await fly();
    expect(ui.text('.ship-fuel-value')).toBe('60 fuel');
    expect(ui.root.querySelectorAll('[data-point="boost"] > g')).toHaveLength(3);
    expect(ui.root.querySelectorAll('[data-point="fuel"]')).toHaveLength(1);
    await act(() => {
      ui.store.tutorial!.ship.value = null;
    });
    expect(has('.ship-gauges')).toBe(false);
    expect(ui.root.querySelectorAll('[data-point="fuel"]'), 'back in the corner').toHaveLength(1);
  });

  it('wait for their lessons, but a nearly empty tank is always shown', async () => {
    await fly(['speed', 'boost']);
    expect(has('.ship-fuel-value')).toBe(false);
    expect(has('[data-point="boost"]')).toBe(true);
    await act(() => {
      ui.store.hud.value = { ...ui.store.hud.value, fuel: 5 };
    });
    expect(has('.ship-gauge.is-low')).toBe(true);
  });

  it('appears what was picked up, summed and once, and goes away', async () => {
    vi.useFakeTimers();
    await fly();
    await act(() => pushPickup(ui.store, 'fuel', 5));
    await act(() => pushPickup(ui.store, 'fuel', 7));
    expect(ui.text('.ship-gains')).toBe('+12 fuel');
    expect(ui.text('.toasts')).toBe('');
    await act(() => void vi.advanceTimersByTime(2000));
    expect(ui.text('.ship-gains')).toBe('');
  });
});

it('draws an arc between two angles', () => {
  expect(arcPath(10, 0, 90)).toBe('M10.0 0.0A10 10 0 0 1 0.0 10.0');
});
