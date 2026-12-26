import { describe, expect, it } from 'vitest';
import { capLightAt, capsRiseAt, fedStar, hazeAt, isClean, rimTurn, speedInHaze } from './fed-star';
import type { Whirlpool } from './types';

/** The white dwarf of the physics thread's sheets, with its whirlpool level. */
const star = (over: number, spin = 45): Whirlpool =>
  fedStar({
    ...{ x: 0, y: 0, z: 0, normal: [0, 1, 0] },
    ...{ radius: 240, mass: 147 * 240 * 240, tesla: 10, spin },
    ...{ rim: 240 + over, outer: 3600, slim: 40, middle: 2e-3, haze: 1e-10 },
  });
const DEGREE = Math.PI / 180;
/** So high over the face, and so many degrees off the plane. */
const place = (high: number, off = 0) => ({
  x: (240 + high) * Math.cos(off * DEGREE),
  y: (240 + high) * Math.sin(off * DEGREE),
  z: 0,
});
/** With the light and latitude as the sheet has them, rounded. */
const sheet = (over: number, light: number, degrees: number): Whirlpool => ({
  ...star(over),
  caps: { light, latitude: degrees * DEGREE, column: 5 },
});
const HARD = sheet(250, 17, 46);

describe('a fed star as one body', () => {
  it.each([
    [400, 7, 52],
    [250, 17, 46],
    [150, 34, 38],
  ])(
    'with its rim %i cu over the face has caps of %i times its light, at %i degrees',
    (over, light, degrees) => {
      const { caps } = star(over);
      expect(Math.abs(caps.light / light - 1)).toBeLessThan(0.04);
      expect(Math.abs(caps.latitude / DEGREE - degrees)).toBeLessThan(0.7);
    },
  );

  it('has a clean bowl only when it turns about as fast as the gas at the rim', () => {
    expect(rimTurn(star(400))).toBeCloseTo(35, 0);
    expect(rimTurn(star(250))).toBeCloseTo(23.4, 0);
    expect([30, 45, 57, 62].map((spin) => isClean(star(400, spin)))).toEqual([
      false,
      true,
      true,
      false,
    ]);
    expect([20, 30, 45].map((spin) => isClean(star(250, spin)))).toEqual([false, true, false]);
  });

  it('has haze that is thicker toward the star, and turns with it', () => {
    const at = (over: number, wide: number) => hazeAt(star(over), wide);
    expect(at(400, 440)).toBeCloseTo(1e-10, 14);
    expect(at(400, 240) / at(400, 640)).toBeCloseTo(5.3, 1);
    expect(at(250, 240) / at(250, 490)).toBeCloseTo(3.9, 1);
    const spot = { high: 0, wide: 300, out: [1, 0, 0] as const };
    const round = (2 * Math.PI * 300) / 45;
    // By the right hand about +y, the side at +x goes to -z.
    const speeds = [-600, 600].map((vz) =>
      speedInHaze(star(400), { ...spot, out: [1, 0, 0] }, [0, 0, vz]),
    );
    expect(speeds[0]).toBeCloseTo(600 - round, 6);
    expect(speeds[1]).toBeCloseTo(600 + round, 6);
  });
});

describe('the light of its caps', () => {
  it('gives the three numbers of the sheet', () => {
    expect(capLightAt(HARD, place(150))).toBeCloseTo(3.047, 2);
    expect(capLightAt(HARD, place(50))).toBe(0);
    expect(capLightAt(HARD, place(100, 20)) / 5.18).toBeCloseTo(1, 1);
  });

  // The multiples of the star's own light at the same place.
  it.each([
    [
      400,
      7,
      52,
      [
        [65, 0, 0],
        [100, 0, 1.6],
        [200, 0, 3],
        [400, 0, 4.2],
        [100, 10, 1.8],
        [12, 40, 9.7],
      ],
    ],
    [
      250,
      17,
      46,
      [
        [65, 0, 3.6],
        [100, 0, 6.1],
        [200, 0, 9.4],
        [30, 10, 2.2],
        [150, 20, 11],
        [12, 40, 58],
      ],
    ],
    [
      150,
      34,
      38,
      [
        [30, 0, 4.2],
        [100, 0, 19],
        [300, 0, 27.1],
        [65, 10, 17],
        [100, 20, 30],
        [30, 40, 161],
      ],
    ],
  ])('agrees with the table for a rim at %i cu', (over, light, degrees, rows) => {
    const w = sheet(over, light, degrees);
    for (const [high, off, times] of rows as [number, number, number][]) {
      const own = (240 / (240 + high)) ** 2;
      const is = capLightAt(w, place(high, off)) / own;
      if (times === 0) expect(is).toBe(0);
      else expect(Math.abs(is / times - 1), `${high} cu, ${off} degrees: ${is}`).toBeLessThan(0.05);
    }
  });

  it('goes behind the limb of the star for a ship that dives in the plane', () => {
    for (const [w, high] of [
      [sheet(400, 7, 52), 75],
      [HARD, 51],
      [sheet(150, 34, 38), 28],
    ] as const) {
      const rise = capsRiseAt(w);
      expect(Math.abs(rise - high)).toBeLessThan(1.5);
      expect(capLightAt(w, place(rise - 0.1))).toBe(0);
      expect(capLightAt(w, place(rise + 0.1))).toBeGreaterThan(0);
    }
  });

  it('is the same over both poles and all the way round', () => {
    const one = capLightAt(HARD, { x: 200, y: 180, z: 150 });
    expect(capLightAt(HARD, { x: 250, y: -180, z: 0 })).toBeCloseTo(one, 9);
  });
});
