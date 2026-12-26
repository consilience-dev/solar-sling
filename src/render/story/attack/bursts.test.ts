import { describe, expect, it } from 'vitest';
import { bursts } from './bursts';
import { TAKES, takeAt, WHEN } from './script';

describe('the script of the attack', () => {
  it('puts its moments in order', () => {
    const w = WHEN;
    const order: number[] = [
      w.dusk,
      w.dawn,
      w.charge,
      w.beam,
      w.shieldFails,
      w.shieldGone,
      w.pierce,
    ];
    order.push(w.sweep, w.sweepEnd, w.beamEnd, w.breakFore, w.plume, w.blast, w.dark, w.end);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('has a camera for every moment', () => {
    for (let t = 0; t < WHEN.end; t += 0.25) expect(TAKES[takeAt(t)]).toBeDefined();
  });
});

describe('bursts', () => {
  it('are the same every time, so that the scene can be wound back', () => {
    expect(JSON.stringify(bursts())).toBe(JSON.stringify(bursts()));
  });

  it('never start before the beam does', () => {
    const { jets, balls, sprays } = bursts();
    for (const b of [...jets, ...balls, ...sprays])
      expect(b.from).toBeGreaterThanOrEqual(WHEN.beam);
  });

  it('keep the great balls of fire for the movie look', () => {
    const { balls } = bursts();
    const of = (s: string) => balls.filter((b) => b.style !== s).map((b) => b.size);
    expect(Math.max(...of('film'))).toBeLessThan(Math.max(...of('real')));
  });
});
