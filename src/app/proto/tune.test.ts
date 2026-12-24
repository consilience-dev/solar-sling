import { describe, expect, it } from 'vitest';
import { momentum } from '@/sim';
import { bindKey, DEFAULT_KEYS, padPreset } from '../controls/bindings';
import { noHands } from '../controls/input';
import { toModel } from './adapter';
import { COMMANDS } from './commands';
import { applySettings, cleanSettings, DEFAULTS, sliderValues, turningFor } from './tune';

describe('settings', () => {
  it('start from the plan: thrust 120, no stabiliser, Rocket League pointing, ring camera', () => {
    expect(cleanSettings(null)).toEqual(DEFAULTS);
    expect(DEFAULTS).toMatchObject({
      thrust: 120,
      stabiliser: false,
      engine: 'rocket',
      camera: 'ring',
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
      camera: 'ring',
      rocks: 1,
    });
  });

  it('keep a whole set of keys, and start over from a broken or doubled one', () => {
    const keys = bindKey(DEFAULT_KEYS, 'thrust', 0, 'KeyK', COMMANDS);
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
    applySettings({ ...DEFAULTS, thrust: 200, turn: 1.25 }, tuning);
    expect(tuning).toMatchObject({ thrust: 200, turnScale: 1.25 });
    expect([tuning.pitchTorque, tuning.pitchDamping]).toEqual([20, 16]);
    applySettings({ ...DEFAULTS, turning: 'classic' }, tuning);
    const { pitchTorque, yawTorque, rollTorque, pitchDamping, yawDamping, rollDamping } = tuning;
    const torque = [pitchTorque, yawTorque, rollTorque].map((v) => v.toFixed(3));
    const damping = [pitchDamping, yawDamping, rollDamping].map((v) => v.toFixed(3));
    expect(torque).toEqual(['12.464', '9.108', '38.350']);
    expect(damping).toEqual(['2.876', '1.917', '4.794']);
    expect(tuning.rollDampingHeld).toBe(1);
  });

  it('fold the keel away for free flight, and take the shorter way to a charge where it was never moved', () => {
    const tuning = { ...momentum.FLIGHT_TUNING };
    applySettings(DEFAULTS, tuning);
    expect(tuning.keelBite).toBe(300);
    expect(applySettings({ ...DEFAULTS, ship: 'free' }, tuning)).toBe(true);
    expect(tuning.keelBite).toBe(0);
    expect(tuning.slingPull).toBe(0);
    applySettings({ ...DEFAULTS, ship: 'sling' }, tuning);
    expect(tuning).toMatchObject({ keelBite: 0, slingPull: 1000 });
    applySettings({ ...DEFAULTS, ship: 'both' }, tuning);
    expect(tuning).toMatchObject({ keelBite: 300, slingPull: 1000 });
    expect(cleanSettings({ ship: 'sling' }).ship).toBe('sling');
    expect(cleanSettings({ keel: false, keelBite: 200 })).toMatchObject({
      ship: 'free',
      keelBite: 200,
    });
    // A choice stays. The tick for the keel was no choice of a ship: it was on unless one took it off.
    expect(cleanSettings({ ship: 'keel' }).ship).toBe('keel');
    expect(cleanSettings({ keel: true }).ship).toBe('both');
    expect(cleanSettings(null).ship).toBe('both');
    expect(cleanSettings({ revision: 3, dodgeKick: 70 }).dodgeKick).toBe(90);
    expect(cleanSettings({ revision: 4, dodgeKick: 70 }).dodgeKick).toBe(70);
    expect(cleanSettings({ revision: 4, stiffness: 0.45 }).stiffness).toBe(0.65);
    expect(cleanSettings({ revision: 4, stiffness: 1, noseSeconds: 0.7 })).toEqual({
      ...DEFAULTS,
      stiffness: 1,
    });
    expect(cleanSettings({ revision: 2, dodgeDistance: 2000 }).dodgeDistance).toBe(1000);
    expect(cleanSettings({ revision: 2, dodgeDistance: 3000 }).dodgeDistance).toBe(3000);
    expect(cleanSettings({ revision: 3, dodgeDistance: 2000 }).dodgeDistance).toBe(2000);
  });

  it('turn as in Rocket League on a controller and stop quickly on keys, unless one is chosen', () => {
    expect(turningFor(DEFAULTS, 'pad')).toBe('steady');
    expect(turningFor(DEFAULTS, 'keys')).toBe('tidy');
    expect(turningFor({ ...DEFAULTS, turning: 'tidy' }, 'pad')).toBe('tidy');
    // Somebody who chose Rocket League's own keeps it.
    expect(turningFor(cleanSettings({ turning: 'classic' }), 'pad')).toBe('classic');
    expect(cleanSettings({ turning: 'steady' }).turning).toBe('steady');
    const tuning = { ...momentum.FLIGHT_TUNING };
    applySettings(DEFAULTS, tuning, 'pad');
    expect(tuning.pitchDamping).toBe(8);
  });

  it("reach a full roll in Rocket League's 0.243 s on a controller", () => {
    const tuning = { ...momentum.FLIGHT_TUNING };
    applySettings(DEFAULTS, tuning, 'pad');
    const s = momentum.createFlight(momentum.makeLeg(1), 0.8, tuning);
    const input = { ...toModel(noHands()), roll: 1 };
    while (s.rollRate < 5.499) momentum.stepFlight(s, input, 1 / 120);
    expect(Math.abs(s.seconds - 0.243)).toBeLessThan(0.01);
  });

  it('hand the dodge to the model by its own names', () => {
    const tuning = { ...momentum.FLIGHT_TUNING };
    applySettings(
      {
        ...DEFAULTS,
        dodgeKick: 90,
        dodgeDistance: 0,
        gateReset: true,
        dodgeFrame: 'screen',
        ringChain: false,
      },
      tuning,
    );
    expect(tuning).toMatchObject({
      dodgeKick: 90,
      dodgeDistance: 0,
      gateReset: true,
      dodgeFrame: 'screen',
      ringChain: false,
    });
    applySettings(DEFAULTS, tuning);
    expect(tuning.dodgeKick).toBe(momentum.FLIGHT_TUNING.dodgeKick);
  });

  it('list only the sliders for the results line', () => {
    expect(sliderValues(DEFAULTS)).toEqual({ thrust: 120, turn: 1, rocks: 1 });
    expect(sliderValues({ ...DEFAULTS, dodgeCut: 200 })).toMatchObject({ rocks: 1, dodgeCut: 200 });
  });

  it('take a new default over the old one that a page had saved, but not over a choice', () => {
    expect(cleanSettings({ deadzone: 0.15 }).deadzone).toBe(0.2);
    expect(cleanSettings({ deadzone: 0.1 }).deadzone).toBe(0.1);
    expect(cleanSettings({ deadzone: 0.15, revision: 2 }).deadzone).toBe(0.15);
  });

  it('read the camera that an earlier version of the page saved', () => {
    expect(cleanSettings({ camera: 'ship' }).camera).toBe('free');
    expect(cleanSettings({ camera: 'target' }).camera).toBe('ring');
  });

  it('name the camera values in the results only when they were moved', () => {
    expect(sliderValues(DEFAULTS)).not.toHaveProperty('swivelSpeed');
    expect(sliderValues({ ...DEFAULTS, swivelSpeed: 6 })).toMatchObject({ swivelSpeed: 6 });
  });

  it('say whether they changed the rules of the flight, by a slider or by another device', () => {
    const tuning = { ...momentum.FLIGHT_TUNING };
    applySettings(DEFAULTS, tuning, 'keys');
    expect(applySettings(DEFAULTS, tuning, 'keys')).toBe(false);
    expect(applySettings({ ...DEFAULTS, camera: 'free', fov: 90 }, tuning, 'keys')).toBe(false);
    expect(applySettings({ ...DEFAULTS, thrust: 200 }, tuning, 'keys')).toBe(true);
    applySettings(DEFAULTS, tuning, 'keys');
    expect(applySettings(DEFAULTS, tuning, 'pad')).toBe(true);
  });

  it('switch the stabiliser on over the sliders and off without a trace', () => {
    const tuning = { ...momentum.FLIGHT_TUNING };
    applySettings({ ...DEFAULTS, topSpeed: 450 }, tuning);
    const free = { ...tuning };
    expect(applySettings({ ...DEFAULTS, topSpeed: 450, stabiliser: true }, tuning)).toBe(true);
    expect(tuning).toMatchObject(momentum.STEADY_FLIGHT);
    applySettings({ ...DEFAULTS, topSpeed: 450 }, tuning);
    expect(tuning).toEqual(free);
    // An earlier version saved the number of a slider that is gone.
    expect(cleanSettings({ stabiliser: 1 }).stabiliser).toBe(false);
  });

  it('keep the button to fly again, unless it flies the ship or is needed for something else', () => {
    expect(cleanSettings({}).againButton).toBe(8);
    expect(cleanSettings({ againButton: 12 }).againButton).toBe(12);
    // B thrusts, Y is the camera.
    for (const button of [1, 3, -1, 2.5]) {
      expect(cleanSettings({ againButton: button }).againButton).toBe(8);
    }
  });

  it('keep a rule for the up of each camera, which is the galaxy by itself', () => {
    expect(cleanSettings({ ringRoof: 'gently', freeRoof: 'always' })).toMatchObject({
      ringRoof: 'gently',
      freeRoof: 'always',
    });
    expect(cleanSettings({ ringRoof: 'sideways' }).ringRoof).toBe('galaxy');
  });
});
