import { expect, it, vi } from 'vitest';
import type { SystemSpec, TransitView } from '@/contracts';
import { transitWithSpare } from './spare-view';

const fakeView = (load: () => Promise<void>) => ({
  load,
  update: vi.fn<TransitView['update']>(),
  dispose: vi.fn(),
});

it('changes to the plain view for good when the real one cannot load', async () => {
  const main = fakeView(() => Promise.reject(new Error('lost')));
  const plain = fakeView(vi.fn(() => Promise.resolve()));
  const onFail = vi.fn();
  const view = transitWithSpare(main, () => plain, onFail);
  await view.load({} as SystemSpec);
  await view.load({} as SystemSpec);
  view.update(...([] as unknown as Parameters<TransitView['update']>));
  expect(onFail).toHaveBeenCalledOnce();
  expect(plain.load).toHaveBeenCalledTimes(2);
  expect(plain.update).toHaveBeenCalledOnce();
  expect(main.update).not.toHaveBeenCalled();
  view.dispose();
  expect(main.dispose).toHaveBeenCalledOnce();
});
