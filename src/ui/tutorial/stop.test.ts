// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type Mounted, mountForTest } from '../test-utils';
import { createMockTutorial } from './mock';
import type { Stop } from './model';

let ui: Mounted;
let next: ReturnType<typeof vi.fn>;
afterEach(() => ui.unmount());

async function stopAt(until: Stop['until']) {
  ui = await mountForTest((s) => {
    s.mode.value = 'transit';
    s.tutorial = createMockTutorial();
    next = vi.fn();
    s.tutorial.actions.next = next as never;
  });
  await act(() => {
    ui.store.tutorial!.stop.value = { text: 'Look here.', speaker: 'pilot', subject: null, until };
  });
}

describe('a stop', () => {
  it('puts the focus on its button, so that Enter goes on', async () => {
    await stopAt('next');
    expect(document.activeElement?.textContent).toBe('Continue');
    await ui.click(ui.button('Continue'));
    expect(next).toHaveBeenCalledWith();
  });

  it('has no button to swallow the key it asks for', async () => {
    await stopAt('anchor');
    expect(ui.text('.stop-do')).toBe('Hold Space or Left mouse');
    expect(document.activeElement).toBe(document.body);
  });

  it('asks for a press where one press holds on and the next lets go', async () => {
    await stopAt('letGo');
    expect(ui.text('.stop-do')).toBe('Let go of Space or Left mouse');
    await act(() => {
      const { assists } = ui.store.tutorial!;
      assists.value = { ...assists.peek(), toggleTether: true };
    });
    expect(ui.text('.stop-do')).toBe('Press Space or Left mouse');
  });

  it('is skipped with one key, but not from behind the pause screen', async () => {
    await stopAt('anchor');
    await ui.press('KeyT');
    expect(next).toHaveBeenCalledWith(true);
    await act(() => {
      ui.store.paused.value = true;
    });
    await ui.press('KeyT');
    expect(next).toHaveBeenCalledOnce();
  });
});
