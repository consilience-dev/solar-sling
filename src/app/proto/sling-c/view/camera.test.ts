import { describe, expect, it } from 'vitest';
import { frameAll, frameFlight, frameHold, SlingCamera, type Subject } from './camera';

const flying: Subject = { x: 0, y: 0, vx: 0, vy: 0.5, held: null, next: null, overview: 0 };

describe('the framing', () => {
  it('makes a grabbed circle at least 30% of the height, on wide and on tall screens', () => {
    for (const aspect of [16 / 9, 4 / 3, 0.75]) {
      const { height } = frameHold({ x: 0, y: 0, ring: 34 }, { x: 60, y: 90, ring: 34 }, aspect);
      expect((2 * 34) / height).toBeGreaterThanOrEqual(0.3);
    }
  });
  it('keeps the ship and the ring it flies to in the picture', () => {
    const next = { x: 70, y: 95, ring: 30 };
    const f = frameFlight({ ...flying, next }, 16 / 9);
    for (const [x, y] of [
      [0, 0],
      [70, 125],
      [100, 95],
    ] as const) {
      expect(Math.abs(x - f.x)).toBeLessThan((f.height * 16) / 18);
      expect(Math.abs(y - f.y)).toBeLessThan(f.height / 2);
    }
  });
  it('shows the whole stage in the look around', () => {
    const f = frameAll({ ...flying, x: 20, y: -260, overview: 270 }, 16 / 9);
    expect(-260 + f.y + f.height / 2).toBeGreaterThan(270);
    expect(-260 + f.y - f.height / 2).toBeLessThan(-270);
  });
  it('sweeps from the look around to the ship in under a second', () => {
    const rig = new SlingCamera();
    const at = { ...flying, y: -260, next: { x: -50, y: -165, ring: 34 } };
    rig.update({ ...at, overview: 270 }, 1 / 60, 0, 0, 1);
    for (let i = 0; i < 60; i++) rig.update(at, 1 / 60, 0, 0, 1);
    const goal = frameFlight(at, 16 / 9);
    expect(rig.viewHeight / goal.height).toBeLessThan(1.05);
    expect(Math.abs(rig.camera.position.y - (at.y + goal.y))).toBeLessThan(6);
  });
});
