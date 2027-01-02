import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { clawPose, WHEN } from '../../attack/script';
import { volley } from './volley';

const pose = WHEN.warp + 20;
const { small, light, aim } = volley(200, 206, pose);
const flying = small.filter((s) => s.go.length() > 0);

describe('the small guns of the enemy', () => {
  it('fire many shots, and every one flies from the enemy toward the Titan', () => {
    const claw = new Vector3();
    clawPose(pose, claw, new Quaternion());
    expect(flying.length).toBeGreaterThan(300);
    for (const s of flying) {
      expect(s.at.distanceTo(claw)).toBeLessThan(330);
      expect(s.go.angleTo(s.at.clone().negate())).toBeLessThan(0.07);
    }
  });

  it('are the same each time', () => {
    expect(volley(200, 206, pose).small).toEqual(small);
  });

  it('turn to where they fire, and light the metal round them for a moment', () => {
    expect(aim(30)).toBeDefined();
    expect(aim(3)).toBeUndefined();
    const one = flying[0]!;
    expect(light(one.from + 0.001, one.at)!.bright).toBeGreaterThan(
      light(one.from + 0.04, one.at)!.bright,
    );
    expect(light(190, one.at)).toBeUndefined();
  });
});
