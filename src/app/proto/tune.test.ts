import { describe, expect, it } from 'vitest';
import { momentum } from '@/sim';
import { bindKey, DEFAULT_KEYS, padPreset } from './bindings';
import { applySettings, cleanSettings, DEFAULTS, sliderValues, turningFor } from './tune';

describe('settings', () => {
  it('start from the plan: thrust 120, no stabiliser, Rocket League pointing, target camera', () => {
    expect(cleanSettings(null)).toEqual(DEFAULTS);
    expect(DEFAULTS).toMatchObject({
      thrust: 120,
      stabiliser: 0,
      engine: 'rocket',
      camera: 'target',
    });
  });

  it('keep what was saved when it is of the right kind, and clamp the sliders', () => {
    const s = cleanSettings({
      thrust: 9999,
      turn: 0.75,
      engine: 'drive',
      camera: 'sideways',
      rocks: 'many',
    });
    expect(s).toMatchObject({
      thrust: 360,
      turn: 0.75,
      engine: 'drive',
      camera: 'target',
      rocks: 1,
    });
  });

  it('keep a whole set of keys, and start over from a broken or doubled one', () => {
    const keys = bindKey(DEFAULT_KEYS, 'thrust', 0, 'KeyK');
    expect(cleanSettings({ keys, picture: 'medium' })).toMatchObject({ keys, picture: 'medium' });
    for (const broken of [{ up: ['KeyW'] }, { ...keys, dodge: ['KeyK', 'KeyJ'] }, 'KeyW', null]) {
      expect(cleanSettings({ keys: broken }).keys).toEqual(DEFAULT_KEYS);
    }
    expect(cleanSettings({ buttons: { ...padPreset('free'), boost: [3] } }).buttons).toEqual(
      padPreset('bumpers'),
    );
    // As the page saved them before a button could have a second place.
    expect(cleanSettings({ buttons: { thrust: 7, boost: 1 } }).buttons).toEqual(
      padPreset('bumpers'),
    );
  });

  it('reach the model through its tuning', () => {
    const tuning = { ...momentum.FLIGHT_TUNING };
    applySettings({ ...DEFAULTS, thrust: 200, turn: 1.25, stabiliser: 1 }, tuning);
    expect(tuning).toMatchObject({ thrustSide: 200, turnScale: 1.25, stabiliser: 1 });
    expect([tuning.pitchTorque, tuning.pitchDamping]).toEqual([20, 16]);
    applySettings({ ...DEFAULTS, turning: 'classic' }, tuning);
    expect([tuning.pitchTorque, tuning.yawTorque, tuning.rollTorque]).toEqual([12.15, 8.92, 36.08]);
    expect([tuning.pitchDamping, tuning.yawDamping, tuning.rollDamping]).toEqual([2.8, 1.89, 4.47]);
    expect(tuning.stabiliser).toBe(0);
  });

  it('turn as in Rocket League on a controller and stop quickly on keys, unless one is chosen', () => {
    expect(turningFor(DEFAULTS, 'pad')).toBe('classic');
    expect(turningFor(DEFAULTS, 'keys')).toBe('tidy');
    expect(turningFor({ ...DEFAULTS, turning: 'tidy' }, 'pad')).toBe('tidy');
    const tuning = { ...momentum.FLIGHT_TUNING };
    applySettings(DEFAULTS, tuning, 'pad');
    expect(tuning.pitchDamping).toBe(2.8);
  });

  it('list only the sliders for the results line', () => {
    expect(sliderValues(DEFAULTS)).toEqual({ thrust: 120, turn: 1, stabiliser: 0, rocks: 1 });
  });
});
