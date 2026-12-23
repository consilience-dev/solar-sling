// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type Mounted, mountForTest } from '../../test-utils';
import { pushToast } from '../../toasts/queue';
import { ARRIVAL_PREVIEWS } from './mock';
import { TEXT } from './text';

let ui: Mounted;
afterEach(() => ui.unmount());
const sheet = () => ui.root.querySelector('.arrival-sheet');
const mount = (preview: keyof typeof ARRIVAL_PREVIEWS) =>
  mountForTest((s) => {
    ARRIVAL_PREVIEWS[preview](s);
    s.actions.chooseLane = vi.fn();
  });

describe('arrival screen', () => {
  it('offers the lanes left to right, the centre one ready, and asks the game for the right one', async () => {
    ui = await mount('arrival');
    const stubs = [...ui.root.querySelectorAll('.arrival-stubs button')];
    expect(stubs.map((b) => b.textContent)).toEqual(['Left lane', 'Centre lane', 'Right lane']);
    expect(document.activeElement).toBe(stubs[1]);
    await ui.click(ui.button('Right lane'));
    expect(ui.store.actions.chooseLane).toHaveBeenCalledWith(2);
  });

  it('warns of a lane into the star and offers another one first', async () => {
    ui = await mount('arrival-risky');
    expect(document.activeElement?.textContent).toBe('Left lane');
    expect(ui.text('.arrival-note')).not.toBe(TEXT.risky);
    const centre = ui.root.querySelectorAll<HTMLElement>('.arrival-stubs button')[1]!;
    expect(centre.textContent).toBe(`Centre lane${TEXT.hot}`);
    await act(() => centre.focus());
    expect(ui.text('.arrival-note')).toBe(TEXT.risky);
    await ui.click(centre);
    expect(ui.store.actions.chooseLane).toHaveBeenCalledWith(1);
  });

  it('lights the lane on the chart that has the focus', async () => {
    ui = await mount('arrival');
    await act(() => ui.button('Left lane').focus());
    expect(ui.text('.arrival-stubs .is-lit')).toBe('Left lane');
    expect(ui.root.querySelectorAll('.chart-lane.is-lit')).toHaveLength(1);
  });

  it('is gone unless the game waits for a lane', async () => {
    ui = await mount('arrival');
    expect(sheet()).not.toBeNull();
    // The keys come once the ship flies.
    expect(ui.root.querySelector('.key-strip.is-on')).toBeNull();
    await act(() => {
      ui.store.choosingLane!.value = false;
    });
    expect(sheet()).toBeNull();
    expect(ui.root.querySelector('.key-strip.is-on')).not.toBeNull();
  });

  it('keeps messages until the ship flies', async () => {
    ui = await mount('arrival');
    await act(() => pushToast(ui.store, { kind: 'info', text: 'New codex page' }));
    expect(ui.root.querySelector('.toast')).toBeNull();
    await act(() => {
      ui.store.choosingLane!.value = false;
    });
    expect(ui.text('.toast-text')).toBe('New codex page');
  });

  it('explains the job at the diner', async () => {
    ui = await mount('arrival-finale');
    expect(ui.text('.arrival-note')).toBe(TEXT.finale);
  });
});
