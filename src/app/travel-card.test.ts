import { describe, expect, it, vi } from 'vitest';
import type { UiActions } from '@/contracts';
import { withTravelCard } from './travel-card';

describe('withTravelCard', () => {
  it('puts up the card first, travels once however often the key is pressed, and can travel again', async () => {
    const calls: string[] = [];
    let isReady = false;
    let painted = () => {};
    const show = (text: string) => {
      calls.push(text);
      return new Promise<void>((done) => {
        painted = done;
      });
    };
    const chooseDestination = vi.fn((id: number) => calls.push(`go ${id}`));
    const actions = withTravelCard(
      { chooseDestination } as unknown as UiActions,
      show,
      (id) => `Place ${id}`,
      () => isReady,
    );
    actions.chooseDestination(4);
    actions.chooseDestination(5);
    expect(calls).toEqual(['Off to Place 4']);
    painted();
    await Promise.resolve();
    expect(calls).toEqual(['Off to Place 4', 'go 4']);
    actions.chooseDestination(6);
    painted();
    await Promise.resolve();
    expect(calls.slice(2)).toEqual(['Off to Place 6', 'go 6']);
    // Nothing comes between the map and a flight that is ready.
    isReady = true;
    actions.chooseDestination(7);
    expect(calls.slice(4)).toEqual(['go 7']);
  });
});
