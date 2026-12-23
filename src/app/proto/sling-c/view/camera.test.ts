import { describe, expect, it } from 'vitest';
import { frameAll, frameFlight, frameHold, type Ring, SlingCamera, type Subject } from './camera';

const flying: Subject = {
  x: 0,
  y: 0,
  vx: 0,
  vy: 0.5,
  held: null,
  next: null,
  ways: [],
  overview: 0,
};

describe('the framing', () => {
  const ring = 34;
  const shows = (f: ReturnType<typeof frameHold>, aspect: number, w: Ring) =>
    Math.abs(w.x - f.x) + w.ring <= (f.height * aspect) / 2 + 1e-6 &&
    Math.abs(w.y - f.y) + w.ring <= f.height / 2 + 1e-6;

  it('holds the held ring and both rings a release can lead to, when they are near', () => {
    const ways = [
      { x: 60, y: 90, ring },
      { x: -110, y: 40, ring },
    ];
    const f = frameHold(ring, ways, 16 / 9);
    for (const w of [{ x: 0, y: 0, ring }, ...ways]) expect(shows(f, 16 / 9, w)).toBe(true);
  });
  it('never makes the held ring smaller than a quarter of the height, and keeps it whole', () => {
    for (const aspect of [16 / 9, 4 / 3]) {
      const f = frameHold(ring, [{ x: 300, y: 900, ring }], aspect);
      expect((2 * ring) / f.height).toBeGreaterThanOrEqual(0.249);
      expect(shows(f, aspect, { x: 0, y: 0, ring })).toBe(true);
    }
  });
  it('stands still on the held world from the grab to the release, wherever the ship is', () => {
    const rig = new SlingCamera();
    const held = { x: 0, y: 0, vx: 0, vy: 0, ring, id: 3 };
    const near = { x: 90, y: 60, ring };
    const at = (angle: number, next: Ring): Subject => ({
      ...flying,
      x: 28 * Math.cos(angle),
      y: 28 * Math.sin(angle),
      held,
      next,
      ways: [next],
    });
    for (let i = 0; i < 60; i++) rig.update(at(0.1 * i, near), 1 / 60, 1 / 60, i / 60, 1);
    const { x, y } = rig.camera.position;
    const height = rig.viewHeight;
    for (let i = 60; i < 240; i++) {
      // What the arrow leads to changes all the time. The picture does not.
      const other = i % 40 < 20 ? near : { x: -200, y: -90, ring };
      rig.update(at(0.1 * i, other), 1 / 60, 1 / 60, i / 60, 1);
      expect(Math.hypot(rig.camera.position.x - x, rig.camera.position.y - y)).toBeLessThan(0.3);
      expect(Math.abs(rig.viewHeight / height - 1)).toBeLessThan(0.005);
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
