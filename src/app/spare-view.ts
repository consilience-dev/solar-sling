import type { TransitView } from '@/contracts';
import type { FlightView } from './types';

/** `main` until it fails to load once, then the view `spare` makes. */
function withSpare<V extends { load(data: never): Promise<void>; dispose(): void }>(
  main: V,
  spare: () => V,
  onFail: (error: unknown) => void,
) {
  let view = main;
  return {
    get: () => view,
    load: async (data: Parameters<V['load']>[0]): Promise<void> => {
      try {
        await view.load(data);
      } catch (error) {
        if (view !== main) throw error;
        onFail(error);
        view = spare();
        await view.load(data);
      }
    },
    dispose() {
      view.dispose();
      if (view !== main) main.dispose();
    },
  };
}

export function transitWithSpare(
  main: TransitView,
  spare: () => TransitView,
  onFail: (error: unknown) => void,
): TransitView {
  const { get, load, dispose } = withSpare(main, spare, onFail);
  return { load, dispose, update: (...args) => get().update(...args) };
}

export function cruiseWithSpare(
  main: FlightView,
  spare: () => FlightView,
  onFail: (error: unknown) => void,
): FlightView {
  const { get, load, dispose } = withSpare(main, spare, onFail);
  return {
    load,
    dispose,
    update: (...args) => get().update(...args),
    setTargetCam: (on) => get().setTargetCam?.(on),
  };
}
