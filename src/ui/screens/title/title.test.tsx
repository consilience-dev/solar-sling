// @vitest-environment happy-dom
import { signal } from '@preact/signals';
import { act } from 'preact/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import type { TripLength } from '../../store';
import { type Mounted, mountForTest, pressGo } from '../../test-utils';

let ui: Mounted;
afterEach(() => ui.unmount());

async function open(suggested: TripLength) {
  ui = await mountForTest((store) => {
    store.mode.value = 'title';
    store.suggestedTrip = signal(suggested);
  });
  return vi.spyOn(ui.store.actions, 'startRun').mockImplementation(() => {});
}
const option = (value: TripLength) =>
  ui.root.querySelector<HTMLInputElement>(`input[value="${value}"]`)!;

it('starts a new player on the short run', async () => {
  const start = await open('short');
  expect(option('short').checked).toBe(true);
  await ui.click(ui.button('New Run'));
  await pressGo(ui);
  expect(start.mock.calls[0]![0].length).toBe('short');
});

it.each(['snack', 'full'] as const)(
  'lets a new player choose the %s run at once',
  async (length) => {
    const start = await open('short');
    await act(() => option(length).click());
    await ui.click(ui.button('New Run'));
    await pressGo(ui);
    expect(start.mock.calls[0]![0].length).toBe(length);
  },
);
