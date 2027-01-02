import { describe, expect, it } from 'vitest';
import { heavy, turned } from './heavy';

const still = { from: 0, to: 10, at: [0, 0, 0], go: [1, 0, 0], nose: [1, 0, 0] } as const;

describe('a small ship with weight', () => {
  it('goes on as it went, whatever way its nose points', () => {
    const fly = heavy({ ...still, turns: [{ from: 1, takes: 4, nose: [0, 0, -1] }] });
    expect(fly(10)!.at.distanceTo(fly(0)!.at)).toBeCloseTo(10);
    expect(fly(6)!.go.x).toBeCloseTo(1);
    const nose = fly(9.9)!.ahead.sub(fly(9.9)!.at);
    expect(nose.z).toBeLessThan(-0.999);
  });

  it('is pushed by its main engines along its nose alone, and needs as long to stop as to start', () => {
    const fly = heavy({
      ...{ ...still, go: [0, 0, 0], to: 20 },
      turns: [{ from: 5, takes: 4, nose: [-1, 0, 0.01] }],
      burns: [
        { from: 0, to: 4, hard: 0.3 },
        { from: 10, to: 14, hard: 0.3 },
      ],
    });
    expect(fly(5)!.go.x).toBeGreaterThan(0.8);
    expect(fly(5)!.go.y).toBeCloseTo(0);
    expect(fly(9)!.go.x).toBeCloseTo(fly(5)!.go.x);
    expect(Math.abs(fly(15)!.go.x)).toBeLessThan(0.02);
  });

  it('leans as it is told, and takes off and stops turning softly', () => {
    const fly = heavy({ ...still, turns: [{ from: 1, takes: 2, nose: [1, 0.3, -1], leans: 0.4 }] });
    expect(fly(0)!.lean).toBeCloseTo(0);
    expect(fly(9.9)!.lean).toBeCloseTo(0.4, 1);
    expect(turned(0)).toBe(0);
    expect(turned(0.5)).toBeCloseTo(0.5);
    expect(turned(1)).toBe(1);
    expect(turned(0.02)).toBeLessThan(0.003);
  });

  it('shows gas only as it begins or ends a turn', () => {
    const fly = heavy({ ...still, turns: [{ from: 1, takes: 4, nose: [0, 0, -1] }] });
    expect(fly(0.9)!.puffs).toHaveLength(0);
    expect(fly(1.2)!.puffs).toHaveLength(2);
    expect(fly(3)!.puffs).toHaveLength(0);
    expect(fly(4.4)!.puffs).toHaveLength(2);
  });
});
