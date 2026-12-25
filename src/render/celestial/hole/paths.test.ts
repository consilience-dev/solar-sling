import { describe, expect, it } from 'vitest';
import { rayFor, SHADOW_RADIUS, trace } from '../../bodies/blackhole/geodesic';
import { angleAt, eyeRow, eyeTable, impactOfRow, makePaths, PATHS, rowOfImpact } from './paths';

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
      expect(row[4 * j]! + inward * row[4 * j + 1]!).toBeCloseTo(stepped, 3);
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
          ? Math.abs(1.9 - (Math.PI / 2 - straight) * row[4 * k + 1]!)
          : 1.9 + straight + row[4 * k + 1]!;
        const t = (psi / paths.whole[k]!) * (W - 1);
        const i = Math.floor(t);
        const line = paths.curves;
        const u = line[k * W + i]! + (line[k * W + i + 1]! - line[k * W + i]!) * (t - i);
        expect(passes ? u / b : u).toBeCloseTo(at!, 3);
      }
  });

  it('gives an eye at any distance its numbers from the table of eyes', () => {
    const [least, lines] = [1.7, 96];
    const table = eyeTable(paths, least, lines, 12);
    for (const distance of [3.1, 14.4, 60, 400]) {
      eyeRow(paths, distance, 12, row);
      const at = (least / distance) * (lines - 1);
      const line = Math.floor(at);
      for (const j of [20, 150, 300, H + 20, H + 200, H + 380]) {
        if (j < H && impactOfRow(j, true) > 0.97 * distance) continue;
        const [a, b] = [0, 1].map((k) => table[(line + k) * 8 * H + 4 * j + 1]!);
        const angle = a! + (b! - a!) * (at - line);
        expect(Math.abs(angle - row[4 * j + 1]!), `${distance} ${j}`).toBeLessThan(0.002);
      }
    }
  });

  it('knows which light never comes near', () => {
    const j = Math.ceil(rowOfImpact(20));
    expect(angleAt(paths, j, 1 / 12)).toBeNull();
    expect(row[4 * j + 2]).toBe(0);
    expect(impactOfRow(0, true)).toBeGreaterThan(SHADOW_RADIUS);
  });

  it('has no seam between light from ahead and light from behind', () => {
    // Seen square to the hole the eye is where the path is nearest: a hair to either side must give nearly one path.
    for (const distance of [3, 5, 24]) {
      eyeRow(paths, distance, 12, row);
      const b = distance / Math.sqrt(1 - 1 / distance);
      const j = Math.floor(rowOfImpact(b));
      const near = 0.12;
      const k = Math.floor(rowOfImpact(b * Math.cos(near)));
      // From u'' = 1.5 u^2 - u at the nearest point, for an eye at rest there.
      const limit = Math.sqrt(1 - 1 / distance) / (1 - 1.5 / distance);
      expect(row[4 * j + 1]! / limit).toBeCloseTo(1, 1);
      expect(Math.abs(row[4 * j + 1]! - row[4 * k + 1]!)).toBeLessThan(0.02);
    }
  });
});
