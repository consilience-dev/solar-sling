import { describe, expect, it } from 'vitest';
import { rayFor, SHADOW_RADIUS, trace } from '../../bodies/blackhole/geodesic';
import { angleAt, eyeRow, impactOfRow, makePaths, PATHS, rowOfImpact } from './paths';

const { rows: H, columns: W } = PATHS;
const paths = makePaths();
const DISTANCE = 24;
const row = new Float32Array(8 * H);
eyeRow(paths, DISTANCE, 12, row);

describe('light paths by table', () => {
  it('finds the row of an impact parameter again', () => {
    for (const j of [3, 40, 200, 380]) {
      expect(rowOfImpact(impactOfRow(j, true))).toBeCloseTo(j, 3);
      expect(rowOfImpact(impactOfRow(j, false))).toBeCloseTo(j, 1);
    }
  });

  it('bends light that comes by as much as stepping along it does', () => {
    for (const j of [150, 200, 260, 330]) {
      const b = impactOfRow(j, true);
      if (b > DISTANCE) continue;
      const stepped = trace(rayFor(b, DISTANCE), 4000).sweep!;
      const inward = Math.PI / 2 - Math.asin((b * Math.sqrt(1 - 1 / DISTANCE)) / DISTANCE);
      expect(row[4 * j]! + inward + row[4 * j + 1]!).toBeCloseTo(stepped, 3);
    }
  });

  it('meets the plane of the gas where the stepped ray does', () => {
    for (const passes of [true, false])
      for (const j of [180, 260, 320]) {
        const b = impactOfRow(j, passes);
        const k = passes ? j : j + H;
        const [at] = trace(rayFor(b, DISTANCE), 4000, [1.9]).at;
        if (!(at! > 0)) continue;
        const straight = Math.asin((b * Math.sqrt(1 - 1 / DISTANCE)) / DISTANCE);
        const psi = passes
          ? Math.abs(1.9 - (Math.PI / 2 - straight) - row[4 * k + 1]!)
          : 1.9 + straight + row[4 * k + 1]!;
        const t = (psi / paths.whole[k]!) * (W - 1);
        const i = Math.floor(t);
        const line = paths.curves;
        const u = line[k * W + i]! + (line[k * W + i + 1]! - line[k * W + i]!) * (t - i);
        expect(passes ? u / b : u).toBeCloseTo(at!, 3);
      }
  });

  it('knows which light never comes near', () => {
    const j = Math.ceil(rowOfImpact(20));
    expect(angleAt(paths, j, 1 / 12)).toBeNull();
    expect(row[4 * j + 2]).toBe(0);
    expect(impactOfRow(0, true)).toBeGreaterThan(SHADOW_RADIUS);
  });
});
