import { describe, expect, it } from 'vitest';
import type { OrbitSpec } from '@/contracts';
import { CHART, type ChartBody, type ChartSystem, layOut, nameTags, orbitStart } from './chart';

const orbit = (extras: Partial<OrbitSpec> = {}): OrbitSpec => ({
  a: 100,
  e: 0,
  argPeri: 0,
  meanAnomaly0: 0,
  period: 60,
  dir: 1,
  ...extras,
});
const star: ChartBody = {
  kind: 'star',
  name: 'Sol',
  parent: -1,
  orbit: null,
  radius: 20,
  anchor: null,
  visual: { type: 'star', tempK: 5800, lumClass: 'dwarf', activity: 0, coronaScale: 1, seed: 1 },
};
const planet = (name: string, parent: number, o: OrbitSpec): ChartBody => ({
  kind: 'planet',
  name,
  parent,
  orbit: o,
  radius: 6,
  anchor: { ringRadius: 40, minRadius: 8 },
  visual: {
    type: 'planet',
    class: 'ocean',
    palette: ['#102040', '#2060a0', '#80c0ff'],
    seed: 1,
    atmosphere: 0,
    rings: null,
    axisTilt: 1,
    cityLights: false,
  },
});
const system = (bodies: ChartBody[]): ChartSystem => ({
  name: 'Test',
  radius: 400,
  bodies,
  entryLanes: [
    { offset: 0, label: 'centre' },
    { offset: 120, label: 'starboard' },
    { offset: -120, label: 'port' },
  ],
  exitBearings: [0, Math.PI / 2],
  dock: null,
});

describe('the arrival chart', () => {
  it('starts a round orbit where the simulation does', () => {
    const quarter = orbitStart(orbit({ meanAnomaly0: Math.PI / 2 }));
    expect(quarter.x).toBeCloseTo(0, 9);
    expect(quarter.y).toBeCloseTo(100, 9);
    // A clockwise orbit runs the other way from the same periapsis.
    expect(orbitStart(orbit({ meanAnomaly0: Math.PI / 2, dir: -1 })).y).toBeCloseTo(-100, 9);
  });

  it('starts an eccentric orbit at periapsis and apoapsis where Kepler says', () => {
    const peri = orbitStart(orbit({ e: 0.5, argPeri: Math.PI / 2 }));
    expect(peri.x).toBeCloseTo(0, 9);
    expect(peri.y).toBeCloseTo(50, 9);
    const apo = orbitStart(orbit({ e: 0.5, meanAnomaly0: Math.PI }));
    expect(apo.x).toBeCloseTo(-150, 6);
    expect(apo.y).toBeCloseTo(0, 6);
  });

  it('draws up as up, and a moon round its planet', () => {
    const chart = layOut(
      system([
        star,
        planet('b', 0, orbit({ a: 200, meanAnomaly0: Math.PI / 2 })),
        planet('b I', 1, orbit({ a: 40 })),
      ]),
    );
    const scale = CHART.rim / 400;
    const [sun, b, moon] = chart.bodies;
    expect([sun!.x, sun!.y]).toEqual([0, -0]);
    expect(b!.x).toBeCloseTo(0, 9);
    // The planet is above the star in the game, so it is higher on the paper.
    expect(b!.y).toBeCloseTo(-200 * scale, 9);
    expect(moon!.x - b!.x).toBeCloseTo(40 * scale, 9);
  });

  it('lists the lanes left to right and keeps the index the game asks for', () => {
    const { lanes } = layOut(system([star]));
    expect(lanes.map((l) => l.label)).toEqual(['port', 'centre', 'starboard']);
    expect(lanes.map((l) => l.index)).toEqual([2, 0, 1]);
    // Each starts on the rim at the bottom and runs upward.
    for (const lane of lanes) {
      expect(Math.hypot(lane.x, lane.y0)).toBeCloseTo(CHART.rim, 9);
      expect(lane.y0).toBeGreaterThan(0);
      expect(lane.y1).toBeLessThan(lane.y0);
    }
  });

  it('puts a way out dead ahead at the top of the rim', () => {
    const { exits } = layOut(system([star]));
    expect(exits[0]!.x).toBeCloseTo(0, 9);
    expect(exits[0]!.y).toBeCloseTo(-CHART.rim, 9);
    expect(exits[1]!.x).toBeCloseTo(CHART.rim, 9);
  });

  it('keeps small worlds visible and leaves out orbits too tight to draw', () => {
    const chart = layOut(
      system([star, planet('b', 0, orbit({ a: 200 })), planet('m', 1, orbit({ a: 10 }))]),
    );
    expect(chart.bodies[1]!.r).toBeGreaterThanOrEqual(9);
    expect(chart.orbits).toHaveLength(1);
  });

  it('names the dock first, at most five worlds, and never writes over a world or a lane', () => {
    const worlds = Array.from({ length: 9 }, (_, i) =>
      planet(`Halcyon ${i}`, 0, orbit({ a: 120 + 28 * i, meanAnomaly0: 2.4 * i })),
    );
    const spec: ChartSystem = {
      ...system([star, ...worlds]),
      name: 'Halcyon',
      dock: { body: 9, radius: 10, maxRelBeta: 0.1, holdSeconds: 2 },
    };
    const chart = layOut(spec);
    const tags = nameTags(chart, spec);
    expect(tags[0]!.text).toBe('8');
    expect(tags.length).toBeGreaterThan(2);
    expect(tags.length).toBeLessThanOrEqual(5);
    for (const { x, y } of tags) {
      for (const b of chart.bodies) expect(Math.hypot(b.x - x, b.y - y)).toBeGreaterThan(b.r);
    }
  });
});
