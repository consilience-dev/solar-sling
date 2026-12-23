// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameEvent } from '@/contracts';
import { type Mounted, mountForTest } from '../test-utils';
import { pushEvents, pushPickup, pushToast } from './queue';

let ui: Mounted;
beforeEach(async () => {
  ui = await mountForTest((s) => {
    s.mode.value = 'transit';
  });
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  ui.unmount();
});

const shown = () => [...ui.root.querySelectorAll('.toast-text')].map((t) => t.textContent);
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const info = (text: string) => pushToast(ui.store, { kind: 'info', text });

describe('toasts', () => {
  it('shows three at most, then the ones that waited', async () => {
    await act(() => ['a', 'b', 'c', 'd'].forEach(info));
    expect(shown()).toEqual(['a', 'b', 'c']);
    await wait(2499);
    expect(shown()).toEqual(['a', 'b', 'c']);
    await wait(1);
    expect(shown()).toEqual(['d']);
    await wait(2500);
    expect(shown()).toEqual([]);
  });

  it('says once that the tank is full instead of adding nothing', async () => {
    await act(() => {
      pushPickup(ui.store, 'fuel', 0);
      pushPickup(ui.store, 'fuel', 0);
      pushPickup(ui.store, 'scrap', 0);
    });
    expect(shown()).toEqual(['Tank full']);
    await act(() => pushPickup(ui.store, 'fuel', 3));
    expect(ui.store.toasts.value.at(-1)).toMatchObject({ text: 'Fuel', detail: '+3' });
  });

  it('praises braking in the finale, whatever the quality of the release', async () => {
    const release = (dw: number): GameEvent => ({
      type: 'tetherRelease',
      body: 1,
      dw,
      w: 1,
      bearing: 0,
      forced: false,
      quality: 'bad',
    });
    await act(() => pushEvents(ui.store, [release(-0.3)]));
    expect(ui.store.toasts.value.at(-1)).toMatchObject({ text: 'Bad release', tone: 'bad' });
    await act(() => {
      ui.store.mode.value = 'finale';
      pushEvents(ui.store, [release(-0.3)]);
    });
    expect(ui.store.toasts.value.at(-1)).toMatchObject({ text: 'Braking', tone: 'good' });
    await act(() => pushEvents(ui.store, [release(0.2)]));
    expect(ui.store.toasts.value.at(-1)).toMatchObject({ text: 'Speeding up', tone: 'bad' });
  });

  it('merges pickups of one kind and restarts their time', async () => {
    await act(() => pushPickup(ui.store, 'scrap', 5));
    await wait(2000);
    await act(() => {
      pushPickup(ui.store, 'scrap', 10);
      pushPickup(ui.store, 'fuel', 4);
    });
    expect(ui.store.toasts.value.map((t) => [t.text, t.detail])).toEqual([
      ['Scrap', '+15'],
      ['Fuel', '+4'],
    ]);
    await wait(2000);
    expect(shown()).toEqual(['Scrap', 'Fuel']);
    await wait(500);
    expect(shown()).toEqual([]);
  });

  it('counts pickups in whole pieces, rounded down, and keeps the rest for the next one', async () => {
    const detail = () => ui.store.toasts.value[0]?.detail;
    await act(() => pushPickup(ui.store, 'scrap', 0.7));
    expect(detail()).toBeUndefined();
    await act(() => pushPickup(ui.store, 'scrap', 3.2));
    expect(detail()).toBe('+3');
    await act(() => pushPickup(ui.store, 'scrap', 0.1));
    expect(detail()).toBe('+4');
  });

  it('shows a warning at once during a stream of pickups', async () => {
    const collect = () => {
      for (const kind of ['fuel', 'snacks', 'scrap'] as const) pushPickup(ui.store, kind, 1);
    };
    await act(collect);
    await act(() => pushEvents(ui.store, [{ type: 'heatWarning', level: 1 }]));
    expect(shown()).toHaveLength(3);
    expect(shown()).toContain('Too hot');
  });

  it('lets a growing pickup count go after five seconds', async () => {
    await act(() => pushPickup(ui.store, 'scrap', 1));
    const first = ui.store.toasts.value[0]?.id;
    for (let i = 0; i < 6; i++) {
      await wait(800);
      await act(() => pushPickup(ui.store, 'scrap', 1));
    }
    expect(ui.store.toasts.value[0]?.id).toBe(first);
    await wait(200);
    expect(shown()).toEqual([]);
  });

  it('updates a repeated warning when its detail changes, and restarts its time', async () => {
    const hit = (hull: number): GameEvent => ({
      type: 'damage',
      amount: 1,
      cause: 'asteroid',
      hull,
    });
    await act(() => pushEvents(ui.store, [hit(2)]));
    await wait(2000);
    await act(() => pushEvents(ui.store, [hit(1)]));
    expect(ui.store.toasts.value.map((t) => t.detail)).toEqual(['Hull 1']);
    await wait(2000);
    expect(shown()).toEqual(['Hit an asteroid']);
  });

  it('holds messages while paused', async () => {
    await act(() => info('a'));
    await act(() => {
      ui.store.paused.value = true;
    });
    await wait(10_000);
    expect(shown()).toEqual(['a']);
    await act(() => {
      ui.store.paused.value = false;
    });
    await wait(2500);
    expect(shown()).toEqual([]);
  });

  it('celebrates clean rings and smashed debris, but not ordinary rings', async () => {
    await act(() =>
      pushEvents(ui.store, [
        { type: 'ringPass', destination: 0, index: 0, clean: false },
        { type: 'ringPass', destination: 0, index: 1, clean: true },
        { type: 'demolish', hazard: 3 },
      ]),
    );
    expect(shown()).toEqual(['Clean ring', 'Smashed it']);
  });

  it('describes sling quality, damage and repeated warnings once', async () => {
    const release: GameEvent = {
      type: 'tetherRelease',
      body: 1,
      dw: 0.082,
      w: 1.2,
      bearing: 0,
      forced: false,
      quality: 'perfect',
    };
    await act(() =>
      pushEvents(ui.store, [
        release,
        { type: 'damage', amount: 1, cause: 'asteroid', hull: 2 },
        { type: 'heatWarning', level: 1 },
        { type: 'heatWarning', level: 1 },
        { type: 'exit', bearing: 0, w: 1 },
      ]),
    );
    expect(ui.store.toasts.value.map((t) => [t.kind, t.text, t.detail])).toEqual([
      ['sling', 'PERFECT', '+0.082'],
      ['warning', 'Hit an asteroid', 'Hull 2'],
      ['warning', 'Too hot', undefined],
    ]);
  });
});
