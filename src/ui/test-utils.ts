import { act } from 'preact/test-utils';
import { createMockStore, mountUi, type UiStore } from './store';

/** Mounts the whole interface over a mock store, for component tests. */
export async function mountForTest(setup: (store: UiStore) => void = () => {}) {
  const root = document.createElement('div');
  document.body.append(root);
  const store = createMockStore();
  setup(store);
  let unmount = () => {};
  await act(() => {
    unmount = mountUi(root, store);
  });
  return {
    root,
    store,
    text: (selector: string) =>
      (root.querySelector(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim(),
    press: (key: string) =>
      act(() => {
        (document.activeElement ?? document.body).dispatchEvent(
          new KeyboardEvent('keydown', { key, code: key, bubbles: true, cancelable: true }),
        );
      }),
    button: (label: string) => {
      const found = [...root.querySelectorAll('button')].find(
        (b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label,
      );
      if (!found) throw new Error(`no button '${label}'`);
      return found;
    },
    click: (el: HTMLElement) => act(() => el.click()),
    unmount: () => {
      unmount();
      root.remove();
    },
  };
}
export type Mounted = Awaited<ReturnType<typeof mountForTest>>;

/** Presses on at the goal card, which ignores a press that comes too soon. */
export async function pressGo(ui: Mounted): Promise<void> {
  const { now } = performance;
  const later = performance.now() + 1000;
  performance.now = () => later;
  await ui.click(ui.button('Go'));
  performance.now = now;
}
