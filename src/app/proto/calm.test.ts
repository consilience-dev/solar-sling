import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { FlightCamera } from '@/render/momentum/camera';
import { createFlightPose, interpolateFlight } from '@/render/momentum/pose';
import { momentum } from '@/sim';
import { applySettings, cameraValues, DEFAULTS } from './tune';

const DT = 1 / 120;
const IDLE: momentum.FlightInput = {
  ...{ engine: 'rocket', pitch: 0, yaw: 0, roll: 0, dirX: 0, dirY: 0 },
  ...{ thrust: false, boost: false, dodge: false },
};
const FAR = new Vector3(0, 0, -9000);

/** How far the nose and the view have turned after `seconds`, when the stick is held aside for the first 0.2 s. */
function flick(seconds: number, stiffness = DEFAULTS.stiffness) {
  const s = momentum.createFlight(momentum.makeLeg(3), 0.8);
  applySettings(DEFAULTS, s.tuning, 'pad');
  // The keel would hold the nose near the way, and this is about a ship that turns as far as it can.
  s.tuning.leadMost = 0;
  const camera = new PerspectiveCamera(70, 16 / 9, 0.5, 60_000);
  const chase = new FlightCamera(camera);
  Object.assign(chase.values, cameraValues({ ...DEFAULTS, stiffness }));
  chase.mode = 'free';
  const pose = createFlightPose();
  const step = (yaw: number) => {
    momentum.stepFlight(s, { ...IDLE, yaw }, DT);
    chase.update(interpolateFlight(s, s, 1, pose), FAR, DT, 0, 0);
  };
  const sight = () => camera.getWorldDirection(new Vector3());
  for (let i = 0; i < 1 / DT; i++) step(0);
  const from = { nose: pose.nose.clone(), sight: sight() };
  for (let t = 0; t < seconds - DT / 2; t += DT) step(t < 0.2 - DT / 2 ? 1 : 0);
  return { nose: pose.nose.angleTo(from.nose), view: sight().angleTo(from.sight) };
}

describe('the free camera on a controller', () => {
  it('lets the ship turn against a calm sky first when the stick is pushed for a moment', () => {
    const { nose, view } = flick(0.3);
    expect(nose).toBeGreaterThan(0.2);
    // Under a third. It was a fifth until PG asked for a camera that comes round sooner (stiffness 0.45 to 0.65).
    expect(view).toBeLessThan(0.3 * nose);
  });

  it('comes round behind the ship afterwards, sooner when it is stiffer', () => {
    const { nose, view } = flick(3);
    expect(view).toBeGreaterThan(0.9 * nose);
    expect(flick(0.5, 1).view).toBeGreaterThan(1.4 * flick(0.5).view);
  });

  it('has a ship that settles soon after the stick is let go, and does not drift on', () => {
    const held = flick(0.2).nose;
    const after = flick(2).nose - held;
    expect(held).toBeGreaterThan(0.17);
    expect(after).toBeLessThan(0.36);
  });
});
