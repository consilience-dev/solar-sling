import { describe, expect, it } from 'vitest';
import { sinh } from '@/core/dmath';
import { layerCount, legRations, legTable, parW, stageMaxW } from './legs';
import { B, makeMap } from './test-fixtures';

describe('par curve and leg table', () => {
  it('counts layers per run length', () => {
    expect(layerCount('full', B)).toBe(12);
    expect(layerCount('snack', B)).toBe(8);
  });

  it('runs par linearly from start to finale', () => {
    expect(parW(0, 12, B)).toBeCloseTo(0.3, 12);
    expect(parW(11, 12, B)).toBeCloseTo(3, 12);
    expect(parW(1, 12, B) - parW(0, 12, B)).toBeCloseTo(2.7 / 11, 12);
  });

  it('reproduces the numbers of 07-economy §2', () => {
    const { legLy, tauStarYears, radiusLy } = legTable(12, B);
    expect(Math.abs(tauStarYears - 1090)).toBeLessThan(1);
    expect(Math.abs(legLy[0]! - 624)).toBeLessThan(2);
    expect(Math.abs(legLy[8]! - 6650)).toBeLessThan(10);
    expect(legLy.slice(9)).toEqual([590, 10]);
    const kly = radiusLy.slice(0, 9).map((r) => Math.round(r / 100) / 10);
    expect(kly).toEqual([26.7, 26.1, 25.1, 23.8, 22.0, 19.6, 16.5, 12.4, 7.3]);
    expect(radiusLy.slice(9)).toEqual([600, 10, 0]);
  });

  it.each([8, 12])('legs of a %i-layer run join up and cost one ration at par', (layers) => {
    const { legLy, tauStarYears, radiusLy } = legTable(layers, B);
    expect(legLy).toHaveLength(layers - 1);
    legLy.forEach((ly, k) => {
      expect(radiusLy[k]! - radiusLy[k + 1]!).toBeCloseTo(ly, 6);
    });
    for (let k = 0; k < layers - 3; k++) {
      expect(legRations(legLy[k]!, parW(k + 1, layers, B), tauStarYears, 1)).toBeCloseTo(1, 12);
    }
  });

  it('starts a snack run where a full run has five disk legs left', () => {
    expect(legTable(8, B).radiusLy[0]).toBe(legTable(12, B).radiusLy[4]);
    expect(legTable(8, B).radiusLy.slice(5)).toEqual([600, 10, 0]);
  });

  it('puts the redline at par on leaving plus the allowed lead', () => {
    const map = makeMap(12);
    expect(stageMaxW(0, map, B)).toBeCloseTo(0.3 + 2.7 / 11 + 0.6, 12);
    expect(stageMaxW(5, map, B)).toBeCloseTo(0.3 + (6 * 2.7) / 11 + 0.6, 12);
    // Par on arrival at the finale is 3.0, so the limit there meets the ship's maximum of 3.6.
    expect(stageMaxW(10, map, B)).toBeCloseTo(3.6, 12);
    expect(stageMaxW(11, map, B)).toBe(B.run.maxW);
    const generous = { ...B, par: { ...B.par, leadCap: 9 } };
    expect(stageMaxW(0, map, generous)).toBe(B.run.maxW);
  });

  it('charges the deficit factors of 07-economy §2', () => {
    const { legLy, tauStarYears } = legTable(12, B);
    const par = parW(9, 12, B);
    const cost = (dw: number) => legRations(legLy[8]!, par + dw, tauStarYears, 1);
    expect(cost(-0.3)).toBeCloseTo(sinh(par) / sinh(par - 0.3), 12);
    expect(cost(-0.3)).toBeCloseTo(1.35, 1);
    // The plan rounds e^0.7 = 2.01 to 2.0; the exact ratio of sinh is slightly higher.
    expect(cost(-0.7)).toBeCloseTo(2.06, 2);
    expect(cost(0.3)).toBeCloseTo(0.74, 2);
    expect(legRations(legLy[8]!, par, tauStarYears, 1.2)).toBeCloseTo(1.2, 12);
  });
});
