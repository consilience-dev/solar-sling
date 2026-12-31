import { Matrix4, Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { PIECES, piecePose, WHEN } from './script';
import { standOn } from './stage';

describe('ships that stand in the hangar', () => {
  it('stay on its floor when the Titan leans over, and let go of it as they leave', () => {
    const spot = new Vector3(-5.4, -0.859, 1.7);
    const t = WHEN.sweepEnd + 40;
    const parked = new Object3D();
    parked.position.copy(spot);
    standOn(parked, 0, t);
    const floor = spot.clone().applyMatrix4(piecePose(PIECES.indexOf('left'), t, new Matrix4()));
    expect(parked.position.distanceTo(floor)).toBeLessThan(1e-6);
    // The floor has moved by more than the legs are long, so this would show.
    expect(floor.distanceTo(spot)).toBeGreaterThan(0.1);
    const away = new Object3D();
    away.position.copy(spot);
    standOn(away, 0, WHEN.launch);
    expect(away.position.distanceTo(spot)).toBe(0);
  });
});
