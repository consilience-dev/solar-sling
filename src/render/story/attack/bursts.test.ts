import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { bursts, isShown } from './bursts';
import { beamEnd, CUT, clawPose, shieldAt, TAKES, takeAt, WHEN } from './script';

describe('the script of the attack', () => {
  it('puts its moments in order', () => {
    const w = WHEN;
    const order: number[] = [w.warp, w.warnCharge, w.warn, w.warnEnd, w.charge, w.beam];
    order.push(w.shieldFails, w.pierce, w.sweep, w.shieldGone, w.sweepEnd, w.beamEnd);
    order.push(w.inner, w.breakAft, w.breakFore, w.plume, w.blast, w.dark, w.end);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('has a camera for every moment', () => {
    for (let t = 0; t < WHEN.end; t += 0.25) expect(TAKES[takeAt(t)]).toBeDefined();
  });
});

describe('the second shot', () => {
  it('goes on into the ship while the shield is still going out', () => {
    expect(WHEN.pierce - WHEN.shieldFails).toBeLessThan(0.4);
    expect(WHEN.pierce).toBeLessThan(WHEN.shieldGone - 1);
    const hull = beamEnd(WHEN.pierce + 0.2, new Vector3());
    expect(hull.distanceTo(CUT.from)).toBeLessThan(0.01);
  });

  it('finds the shield whole, though the first shot has tried it', () => {
    const s = { on: 0, press: 0, load: 0, gone: 0, since: 0 };
    for (let t = WHEN.warn; t < WHEN.shieldFails; t += 0.1) expect(shieldAt(t, s).gone).toBe(0);
    expect(shieldAt(WHEN.charge, s).on).toBeLessThan(0.05);
  });
});

describe('the claw', () => {
  it('is there all of a sudden', () => {
    const at = (t: number) => {
      const p = new Vector3();
      clawPose(t, p, new Quaternion());
      return p;
    };
    const there = at(WHEN.warp + 2);
    expect(at(WHEN.warp).distanceTo(there)).toBeGreaterThan(10000);
    expect(at(WHEN.warp + 0.3).distanceTo(there)).toBeLessThan(70);
  });
});

describe('bursts', () => {
  it('are the same every time, so that the scene can be wound back', () => {
    expect(JSON.stringify(bursts())).toBe(JSON.stringify(bursts()));
  });

  it('never start before the first shot', () => {
    const { jets, balls, sprays } = bursts();
    for (const b of [...jets, ...balls, ...sprays])
      expect(b.from).toBeGreaterThanOrEqual(WHEN.warn);
  });

  it('mix real holes with one great ball of fire at the end', () => {
    const shown = bursts().balls.filter((b) => isShown(b, 'mix') && b.style === 'film');
    expect(shown.length).toBeGreaterThan(4);
    for (const b of shown) expect(b.from).toBeGreaterThanOrEqual(WHEN.blast);
  });

  it('keep the great balls of fire for the movie look', () => {
    const { balls } = bursts();
    const of = (s: string) => balls.filter((b) => b.style !== s).map((b) => b.size);
    expect(Math.max(...of('film'))).toBeLessThan(Math.max(...of('real')));
  });
});
