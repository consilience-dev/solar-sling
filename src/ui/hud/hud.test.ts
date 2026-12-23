// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FlightHud } from '../cruise-moves';
import { type Mounted, mountForTest } from '../test-utils';

let ui: Mounted;
beforeEach(async () => {
  ui = await mountForTest((s) => {
    s.mode.value = 'transit';
  });
});
afterEach(() => ui.unmount());

const set = (patch: Partial<FlightHud>) =>
  act(() => {
    ui.store.hud.value = { ...ui.store.hud.value, ...patch };
  });

describe('flight display', () => {
  it('formats speed, gamma, clocks and distance', async () => {
    await set({
      mode: 'cruise',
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

  it('measures speed against the redline of the layer', async () => {
    const bar = () => ui.root.querySelector('.hud-bar--speed')?.getAttribute('style');
    await set({ w: 1, limitW: 2 });
    expect(bar()).toContain('--fill: 50.0%');
    expect(ui.text('.hud-limit')).toBe('redline 0.9640');
    await set({ w: 2 });
    expect(ui.text('.hud-limit')).toBe('REDLINE!');
  });

  it('shows the clocks in flight only, the score once there is one, and no name twice', async () => {
    await set({ mode: 'transit', score: 0, systemName: 'Sgr A*', regionName: 'Sgr A*' });
    expect(ui.text('.hud-clocks')).toBe('');
    expect(ui.text('.hud-region')).toBe('');
    await set({ mode: 'cruise', score: 300 });
    expect(ui.text('.hud-clocks')).toContain('Ship time');
    expect(ui.text('.hud-clocks')).toContain('300');
  });

  it('says to let go before the line overheats', async () => {
    await set({ tethered: true, tetherHeat: 0.2 });
    expect(ui.text('.hud-dial-tether')).toBe('tether');
    await set({ tetherHeat: 0.95 });
    expect(ui.text('.hud-dial-tether')).toBe('LET GO!');
  });

  it('asks for braking in the finale and never mentions par', async () => {
    await set({ mode: 'finale', w: 1, parW: 3 });
    expect(ui.text('.hud-limit')).toBe('brake to dock');
    expect(ui.root.textContent).not.toContain('par');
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

  it('hides the snack clock and its costs when hunger is off', async () => {
    await set({ snacks: 0.5, legCostPreview: 5, hungerOff: true });
    expect(ui.root.querySelector('.hud-supply--snacks')).toBeNull();
    expect(ui.root.querySelector('.hud-note')).toBeNull();
    expect(ui.root.querySelector('.hud-supply--fuel')).not.toBeNull();
  });

  it('shows the medal earned so far, in slingshot view only', async () => {
    expect(ui.root.querySelector('.hud-medals')).toBeNull();
    await set({ medalNow: 0 });
    const label = () => ui.root.querySelector('.hud-medals')?.getAttribute('aria-label');
    expect(label()).toBe('Medal: No medal yet');
    await set({ medalNow: 2 });
    expect(label()).toBe('Medal: Silver');
    expect(ui.root.querySelectorAll('.hud-medal.is-on')).toHaveLength(2);
    await set({ mode: 'cruise' });
    expect(ui.root.querySelector('.hud-medals')).toBeNull();
  });

  it('shows stars once the run counts them', async () => {
    expect(ui.root.querySelector('.hud-stars')).toBeNull();
    await set({ stars: 0 });
    expect(ui.text('.hud-stars')).toContain('0');
  });

  it('shows the strain on the line only while tethered', async () => {
    await set({ tethered: true });
    expect(ui.root.querySelector('.hud-arc--tether')).not.toBeNull();
    await set({ tethered: false });
    expect(ui.root.querySelector('.hud-arc--tether')).toBeNull();
  });

  it('counts rings in cruise only', async () => {
    await set({ mode: 'cruise', ringsPassed: 3, ringsTotal: 5 });
    expect(ui.text('.hud-rings')).toBe('3/5 rings');
    await set({ mode: 'transit' });
    expect(ui.root.querySelector('.hud-rings')).toBeNull();
  });

  it('shows dodge readiness in cruise, ready when the app says nothing', async () => {
    expect(ui.root.querySelector('.hud-dodge')).toBeNull();
    await set({ mode: 'cruise' });
    const label = () => ui.root.querySelector('.hud-dodge')?.getAttribute('aria-label');
    expect(label()).toBe('Dodge ready');
    await set({ dodgeReady: 0.4 });
    expect(label()).toBe('Dodge recharging');
    expect(ui.root.querySelector('.hud-arc--dodge')?.getAttribute('style')).toContain('0.4');
  });

  it('shows flow only in cruise and only while it lasts', async () => {
    await set({ mode: 'cruise', flow: true });
    expect(ui.text('.hud-flow b')).toBe('FLOW');
    await set({ flow: false });
    expect(ui.root.querySelector('.hud-flow')).toBeNull();
    await set({ mode: 'transit', flow: true });
    expect(ui.root.querySelector('.hud-flow')).toBeNull();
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
