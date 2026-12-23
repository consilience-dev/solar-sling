import { describe, expect, it, vi } from 'vitest';
import type { UiActions } from '@/contracts';
import { withSounds } from './menu-sounds';
import type { MusicalAudio } from './types';

describe('withSounds', () => {
  const heard: string[] = [];
  const audio = { playUi: (name: string) => heard.push(name) } as unknown as MusicalAudio;
  const actions = new Proxy({} as UiActions, {
    ownKeys: () => ['rerollUpgrades', 'setQuality'],
    getOwnPropertyDescriptor: (_, key) => ({
      configurable: true,
      enumerable: true,
      value: spy[key],
    }),
    get: (_, key) => spy[key],
  });
  const spy: Record<string | symbol, () => void> = {};
  for (const name of [
    'startRun',
    'chooseDestination',
    'chooseUpgrade',
    'rerollUpgrades',
    'chooseLane',
    'pause',
    'abandonRun',
    'backToTitle',
    'setQuality',
  ])
    spy[name] = vi.fn();

  it('plays a sound for every choice and still carries it out', () => {
    const sounding = withSounds(actions, audio, (card) => card === 1);
    sounding.startRun({ seed: 1, difficulty: 'main', length: 'snack', daily: false });
    sounding.chooseDestination(3);
    sounding.chooseUpgrade(0);
    sounding.chooseUpgrade(1);
    sounding.chooseUpgrade(null);
    sounding.rerollUpgrades?.();
    sounding.chooseLane(2);
    sounding.pause(true);
    sounding.pause(false);
    sounding.abandonRun();
    sounding.backToTitle();
    expect(heard).toEqual([
      'uiSelect',
      'uiSelect',
      'uiSelect',
      'uiPurchase',
      'uiSelect',
      'uiPurchase',
      'uiSelect',
      'uiBack',
      'uiSelect',
      'uiBack',
      'uiBack',
    ]);
    for (const name of ['startRun', 'rerollUpgrades', 'chooseLane', 'backToTitle'])
      expect(spy[name]).toHaveBeenCalledOnce();
    expect(spy.chooseUpgrade).toHaveBeenCalledTimes(3);
  });

  it('can be put back into the object it was made from', () => {
    const own: UiActions = { ...actions };
    Object.assign(
      own,
      withSounds(own, audio, () => false),
    );
    const calls = vi.mocked(spy.backToTitle!).mock.calls.length;
    own.backToTitle();
    expect(spy.backToTitle).toHaveBeenCalledTimes(calls + 1);
  });
});
