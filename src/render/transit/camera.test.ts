import { describe, expect, it } from 'vitest';
import { C_SU } from '@/contracts';
import { type CameraFollow, framePair, Spring, TransitCamera, targetViewHeight } from './camera';

const ASPECT = 16 / 9;
const DT = 1 / 60;
const still = { vx: 0, vy: 0 };

describe('Spring', () => {
  it('reaches the same place whatever the frame rate', () => {
    const fine = new Spring(0.25);
    const coarse = new Spring(0.25);
    for (let i = 0; i < 60; i++) fine.step(1, 1 / 120);
    for (let i = 0; i < 5; i++) coarse.step(1, 0.1);
    expect(coarse.value).toBeCloseTo(fine.value, 9);
    expect(fine.value).toBeGreaterThan(0.85);
  });
  it('never overshoots from rest', () => {
    const s = new Spring(0.25);
    for (let i = 0; i < 300; i++) expect(s.step(1, DT)).toBeLessThanOrEqual(1);
  });
});

describe('targetViewHeight', () => {
  it('follows speed from 110 to 190 su', () => {
    expect(targetViewHeight(0, 0, ASPECT)).toBe(110);
    expect(targetViewHeight(0.5, 0, ASPECT)).toBe(150);
    expect(targetViewHeight(1, 0, ASPECT)).toBe(190);
  });
  it('widens until a tethered ring fits, on tall screens too', () => {
    // A small ring leaves the view as wide as in free flight, to see where to go next.
    expect(targetViewHeight(0.5, 24, ASPECT)).toBe(150);
    expect(targetViewHeight(0, 40, ASPECT)).toBe(110);
    for (const aspect of [ASPECT, 0.5]) {
      const h = targetViewHeight(0.4, 90, aspect);
      // Half the picture, less the look-ahead the camera may lean by.
      const lean = 0.08 * Math.min(1, aspect) * h;
      expect(Math.min(h, h * aspect) / 2 - lean).toBeGreaterThan(90);
    }
  });
});

describe('TransitCamera', () => {
  const fly = (rig: TransitCamera, f: CameraFollow, frames: number, dt = DT) => {
    for (let i = 0; i < frames; i++) {
      f.x += f.vx * C_SU * dt;
      f.y += f.vy * C_SU * dt;
      if (f.tether) f.tether.y += f.tether.vy * C_SU * dt;
      rig.update(f, dt, 0, 0);
    }
  };

  it('looks ahead by 0.30 of the view height and does not lag in steady flight', () => {
    const rig = new TransitCamera(C_SU);
    rig.resize(ASPECT);
    const f: CameraFollow = { x: 0, y: 0, vx: 0, vy: 0.9, next: null, tether: null };
    rig.update(f, 0, 0, 0);
    fly(rig, f, 240);
    expect(rig.viewHeight).toBeCloseTo(182, 3);
    expect(rig.camera.position.y - f.y).toBeCloseTo(0.3 * 182, 2);
    expect(rig.camera.position.x).toBeCloseTo(0, 6);
  });

  it('keeps position and speed continuous when a tether starts and ends', () => {
    const rig = new TransitCamera(C_SU);
    rig.resize(ASPECT);
    const f: CameraFollow = { x: 0, y: 0, vx: 0, vy: 0.8, next: null, tether: null };
    rig.update(f, 0, 0, 0);
    fly(rig, f, 120);
    const dt = 1 / 1000; // a jump in speed stays the same at tiny steps, smooth acceleration vanishes
    let last = rig.camera.position.y;
    let speed = f.vy * C_SU;
    const watch = (frames: number) => {
      for (let i = 0; i < frames; i++) {
        fly(rig, f, 1, dt);
        const now = (rig.camera.position.y - last) / dt;
        expect(Math.abs(now - speed)).toBeLessThan(12);
        speed = now;
        last = rig.camera.position.y;
      }
    };
    watch(40);
    const at = { x: 15, y: f.y, vx: 0, vy: 0.2, ring: 30, id: 3, beta: 0.6 };
    f.tether = at;
    watch(500);
    f.tether = null;
    watch(500);
  });

  it('grabs a moving body without a jump when the game clock runs three times faster', () => {
    const rig = new TransitCamera(C_SU);
    rig.resize(ASPECT);
    const pace = 3;
    const f: CameraFollow = { x: 0, y: 0, vx: 0, vy: 0.6, next: null, tether: null };
    const step = () => {
      f.y += f.vy * C_SU * DT * pace;
      if (f.tether) f.tether.y += f.tether.vy * C_SU * DT * pace;
      rig.update(f, DT, 0, 0, DT * pace);
    };
    rig.update(f, 0, 0, 0);
    for (let i = 0; i < 200; i++) step();
    const y0 = rig.camera.position.y;
    step();
    const usual = rig.camera.position.y - y0;
    f.tether = { x: 15, y: f.y, vx: 0, vy: 0.2, ring: 30, id: 3, beta: 0.6 };
    const y1 = rig.camera.position.y;
    step();
    expect(Math.abs(rig.camera.position.y - y1 - usual)).toBeLessThan(0.5 * usual);
  });

  it('moves to show the next ring during a hold and is thrown back by a release', () => {
    const rig = new TransitCamera(C_SU);
    rig.resize(ASPECT);
    const tether = { x: 0, y: 0, ...still, ring: 25, id: 0, beta: 0.5 };
    const next = { x: 60, y: 130, ring: 24 };
    const f: CameraFollow = { x: 20, y: 0, vx: 0, vy: 0.7, next: null, tether };
    rig.update(f, 0, 0, 0);
    f.next = next;
    fly(rig, f, 200);
    const { x, y } = rig.camera.position;
    for (const c of [tether, next]) {
      expect(Math.abs(c.y - y) + c.ring).toBeLessThan(rig.viewHeight / 2);
      expect(Math.abs(c.x - x) + c.ring).toBeLessThan((rig.viewHeight / 2) * ASPECT);
    }
    const tight = rig.viewHeight;
    rig.punch(1);
    fly(rig, f, 8);
    expect(rig.viewHeight).toBeGreaterThan(1.02 * tight);
  });

  it('keeps the ship and the ring it flies to in the picture after a release', () => {
    for (const [x, y] of [
      [40, 150],
      [-120, 90],
      [170, 20],
    ] as const) {
      const rig = new TransitCamera(C_SU);
      rig.resize(ASPECT);
      const f: CameraFollow = { x: 0, y: 0, vx: 0, vy: 0, next: { x, y, ring: 24 }, tether: null };
      const d = Math.hypot(x, y);
      f.vx = (0.8 * x) / d;
      f.vy = (0.8 * y) / d;
      rig.update(f, 0, 0, 0);
      // All the way there.
      for (let left = d; left > 24; left -= 0.8 * C_SU * DT) {
        const at = rig.camera.position;
        const half = rig.viewHeight / 2;
        for (const c of [{ x: f.x, y: f.y, ring: 5 }, f.next!]) {
          expect(Math.abs(c.x - at.x) + c.ring).toBeLessThan(half * ASPECT);
          expect(Math.abs(c.y - at.y) + c.ring).toBeLessThan(half);
        }
        fly(rig, f, 1);
      }
    }
  });

  it('holds still while the ship circles a resting body', () => {
    const rig = new TransitCamera(C_SU);
    rig.resize(ASPECT);
    const tether = { x: 0, y: 0, ...still, ring: 25, id: 0, beta: 0.7 };
    const f: CameraFollow = { x: 20, y: 0, vx: 0, vy: 0.7, next: null, tether };
    rig.update(f, 0, 0, 0);
    let far = 0;
    for (let i = 0; i < 400; i++) {
      const a = i * DT * 2.1;
      f.x = 20 * Math.cos(a);
      f.y = 20 * Math.sin(a);
      f.vx = -0.7 * Math.sin(a);
      f.vy = 0.7 * Math.cos(a);
      rig.update(f, DT, 0, 0);
      far = Math.max(far, Math.hypot(rig.camera.position.x, rig.camera.position.y));
    }
    expect(far).toBeLessThan(0.1 * rig.viewHeight);
  });

  it('keeps the ship in view on a tall screen', () => {
    const rig = new TransitCamera(C_SU);
    rig.resize(0.46);
    const f: CameraFollow = { x: 0, y: 0, vx: 0.9, vy: 0, next: null, tether: null };
    rig.update(f, 0, 0, 0);
    fly(rig, f, 200);
    expect(rig.camera.position.x - f.x).toBeLessThan(0.45 * 0.46 * rig.viewHeight);
  });

  it('shakes only when asked to', () => {
    const rig = new TransitCamera(C_SU);
    const f: CameraFollow = { x: 5, y: 5, ...still, next: null, tether: null };
    rig.update(f, 0, 0, 0);
    rig.addShake(1);
    rig.update(f, DT, 0.3, 0);
    expect(rig.camera.position.x).toBeCloseTo(5, 9);
    rig.update(f, DT, 0.3, 1);
    expect(Math.abs(rig.camera.position.x - 5)).toBeGreaterThan(0.01);
    fly(rig, f, 200);
    rig.update(f, DT, 0.4, 1);
    expect(rig.camera.position.x).toBeCloseTo(5, 6);
  });

  it('shows the held ring and the next one together, clear of the panels', () => {
    const t = { x: 5, y: 9, vx: 0, vy: 0, ring: 25, id: 0, beta: 0.8 };
    for (const [x, y] of [
      [60, 90],
      [-110, 40],
      [10, 130],
    ] as const) {
      const next = { x: 5 + x, y: 9 + y, ring: 24 };
      const p = framePair(t, next, 16 / 9);
      for (const c of [
        { x: 0, y: 0, ring: 25 },
        { x, y, ring: 24 },
      ]) {
        expect(Math.abs(c.x - p.x) + c.ring).toBeLessThan((p.height / 2) * (16 / 9));
        expect(c.y - p.y + c.ring).toBeLessThan(0.33 * p.height);
        expect(c.y - p.y - c.ring).toBeGreaterThan(-0.38 * p.height);
      }
    }
    // Too far away to fit: the held ring still is.
    const far = framePair(t, { x: 5, y: 700, ring: 24 }, 16 / 9);
    expect(25 + far.y).toBeLessThan(far.height / 2);
  });
});
