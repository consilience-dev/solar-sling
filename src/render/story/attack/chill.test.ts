import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { chill } from './chill';
import { hangarField, MOUTH } from './field';
import { CUT, WHEN } from './script';

describe('the wound when its fire is out', () => {
  it('has its lamps below the cut, and none outside the ship', () => {
    const { lamps } = chill();
    const [m, at] = [new Matrix4(), new Vector3()];
    for (let i = 0; i < lamps.count; i++) {
      lamps.getMatrixAt(i, m);
      at.setFromMatrixPosition(m);
      expect(at.y).toBeLessThan(CUT.from.y);
      expect(Math.abs(at.x)).toBeLessThan(2);
    }
  });
  it('lets the air straight out, without any flame', () => {
    for (const j of chill().air) {
      expect(j.hot).toBe(0);
      expect(j.way.y).toBeGreaterThan(0.95);
      expect(j.from).toBeLessThan(WHEN.sweepEnd);
    }
  });
});

describe('the field in the mouth of the hangar', () => {
  it('is not there in the older film, and lights up only for ships that go through', () => {
    const field = hangarField();
    expect(field.mesh.visible).toBe(false);
    field.update([{ since: 0.1, z: MOUTH.at[2], y: MOUTH.at[1] }]);
    expect(field.mesh.visible).toBe(true);
    field.update(undefined);
    expect(field.mesh.visible).toBe(false);
  });
});
