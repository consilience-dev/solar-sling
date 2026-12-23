// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { HudModel } from '@/contracts';
import { type Mounted, mountForTest } from '../test-utils';

let ui: Mounted;
beforeEach(async () => {
  ui = await mountForTest((s) => {
    s.mode.value = 'transit';
  });
});
afterEach(() => ui.unmount());

const set = (patch: Partial<HudModel>) =>
  act(() => {
    ui.store.hud.value = { ...ui.store.hud.value, ...patch };
  });

describe('flight display', () => {
  it('formats speed, gamma, clocks and distance', async () => {
    await set({
      beta: 0.995,
      gamma: 10,
      shipYears: 1234,
      galaxyYears: 1234567,
      distanceLy: 26700,
    });
    expect(ui.text('.hud-speed-value .ui-sr')).toBe('0.9950');
    expect(ui.text('.hud-gamma')).toBe('γ ×10.0');
    expect(ui.text('.hud-clocks')).toContain('1,234 yr');
    expect(ui.text('.hud-clocks')).toContain('1,234,567 yr');
    expect(ui.text('.hud-distance')).toBe('26,700 ly');
  });

  it('says ahead or behind par in words', async () => {
    await set({ w: 2, parW: 1.5 });
    expect(ui.text('.hud-par')).toBe('ahead of par');
    await set({ w: 1 });
    expect(ui.text('.hud-par')).toBe('behind par');
  });

  it('warns when snacks are low, and only then', async () => {
    expect(ui.root.querySelector('.hud-supply--snacks.is-low')).toBeNull();
    await set({ snacks: 1.5 });
    expect(ui.root.querySelector('.hud-supply--snacks.is-low')).not.toBeNull();
    expect(ui.text('.hud-note')).toBe('Snacks low');
  });

  it('shows what the leg costs, and when it cannot be paid', async () => {
    await set({ mode: 'cruise', legCostPreview: 1.3 });
    expect(ui.text('.hud-note')).toBe('this leg: 1.3 rations');
    await set({ legCostPreview: 5 });
    expect(ui.text('.hud-note')).toBe('this leg: 5.0 rations (not enough)');
  });

  it('shows the release preview only while tethered', async () => {
    await set({ tethered: true, dwPreview: 0.082 });
    expect(ui.text('.hud-release.is-gain .ui-sr')).toBe('+0.082');
    await set({ dwPreview: -0.14 });
    expect(ui.text('.hud-release.is-loss .ui-sr')).toBe('\u22120.140');
    expect(ui.text('.hud-release small')).toBe('if you release');
    await set({ tethered: false, dwPreview: null });
    expect(ui.root.querySelector('.hud-release')).toBeNull();
    expect(ui.root.querySelector('.hud-arc--tether')).toBeNull();
  });

  it('counts rings in cruise only', async () => {
    await set({ mode: 'cruise', ringsPassed: 3, ringsTotal: 5 });
    expect(ui.text('.hud-rings')).toBe('3/5 rings');
    await set({ mode: 'transit' });
    expect(ui.root.querySelector('.hud-rings')).toBeNull();
  });

  it('survives an empty ship', async () => {
    await set({ fuel: 0, maxFuel: 0, snacks: 0, maxSnacks: 0, hull: 0, boost: 0, maxBoost: 0 });
    expect(ui.root.innerHTML).not.toMatch(/NaN|Infinity/);
  });

  it('pauses from the touch button without taking focus from the ship', async () => {
    const button = ui.button('Pause');
    expect(button.tabIndex).toBe(-1);
    await ui.click(button);
    expect(ui.store.paused.value).toBe(true);
  });
});
