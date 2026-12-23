import { describe, expect, it } from 'vitest';
import { C_SU, type HazardSpec, type OrbitSpec } from '@/contracts';
import {
  CHART,
  type ChartBody,
  type ChartSystem,
  defaultLane,
  type LaneLine,
  layOut,
  nameTags,
  orbitStart,
} from './chart';

const orbit = (extras: Partial<OrbitSpec> = {}): OrbitSpec => ({
  a: 100,
  e: 0,
  argPeri: 0,
  meanAnomaly0: 0,
  period: 60,
  dir: 1,
  ...extras,
});
/** Rapidity of the ship on arrival. */
const W = 0.6;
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
      W,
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
    const { lanes } = layOut(system([star]), W);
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
    const { exits } = layOut(system([star]), W);
    expect(exits[0]!.x).toBeCloseTo(0, 9);
    expect(exits[0]!.y).toBeCloseTo(-CHART.rim, 9);
    expect(exits[1]!.x).toBeCloseTo(CHART.rim, 9);
  });

  it('keeps small worlds visible and leaves out orbits too tight to draw', () => {
    const chart = layOut(
      system([star, planet('b', 0, orbit({ a: 200 })), planet('m', 1, orbit({ a: 10 }))]),
      W,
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
    const chart = layOut(spec, W);
    const tags = nameTags(chart, spec);
    expect(tags[0]!.text).toBe('8');
    expect(tags.length).toBeGreaterThan(2);
    expect(tags.length).toBeLessThanOrEqual(5);
    for (const { x, y } of tags) {
      for (const b of chart.bodies) expect(Math.hypot(b.x - x, b.y - y)).toBeGreaterThan(b.r);
    }
  });

  it('marks a lane through the star or its heat, and offers a clear one first', () => {
    const hot: ChartBody = { ...star, heat: { radius: 60, rate: 1 } };
    const lanes = (centre: number, port: number, sun = hot) => {
      const spec = system([sun]);
      spec.entryLanes = [
        { offset: port, label: 'port' },
        { offset: centre, label: 'centre' },
      ];
      const chart = layOut(spec, W);
      return [chart.lanes.filter((l) => l.isRisky).map((l) => l.label), defaultLane(chart)];
    };
    expect(lanes(70, -120)).toEqual([[], 1]);
    expect(lanes(40, -120)).toEqual([['centre'], 0]);
    expect(lanes(40, -120, star)).toEqual([[], 1]);
    // Nothing better to offer.
    expect(lanes(0, -30)).toEqual([['port', 'centre'], 1]);
  });

  it('follows a sun that moves, and marks the lane where the ship would meet it', () => {
    // The ship is level with the centre after `radius / speed` seconds, when the sun has turned half a circle.
    const seconds = 400 / (C_SU * Math.tanh(W));
    const sun: ChartBody = { ...star, orbit: orbit({ a: 120, period: 2 * seconds }) };
    const spec = system([sun]);
    // It starts on the right. The ship meets it on the left.
    const marked = layOut(spec, W).lanes.filter((l) => l.isRisky);
    expect(marked.map((l) => l.label)).toEqual(['port']);
  });
  it('offers a lane that no beam and no flare crosses, and says which one they do cross', () => {
    const seconds = 400 / (C_SU * Math.tanh(W));
    const beam = (length: number): HazardSpec => ({
      kind: 'beam',
      body: 0,
      count: 1,
      halfWidth: 0.05,
      innerRadius: 0,
      length,
      // It points straight down while the ship comes up the middle.
      angVel: 0,
      phase0: -Math.PI / 2,
      damage: 1,
      stunSeconds: 1,
    });
    const flare: HazardSpec = {
      kind: 'flare',
      body: 0,
      damage: 1,
      events: [
        {
          t0: 0,
          warn: 1,
          angle: -Math.PI / 2,
          halfWidth: 0.1,
          speed: 200 / seconds,
          range: 390,
          thickness: 10,
        },
      ],
    };
    const look = (...hazards: HazardSpec[]) => {
      const spec = { ...system([{ ...star, radius: 1 }]), hazards };
      spec.entryLanes = [
        { offset: -120, label: 'port' },
        { offset: 0, label: 'centre' },
      ];
      const chart = layOut(spec, W);
      return chart.lanes.filter((l) => l.isSwept).map((l) => l.label);
    };
    expect(look()).toEqual([]);
    expect(look(beam(390))).toEqual(['centre']);
    expect(look(flare)).toEqual(['centre']);
    const lanes = [
      { label: 'port', index: 0, isRisky: false, isSwept: false },
      { label: 'centre', index: 1, isRisky: false, isSwept: true },
    ] as LaneLine[];
    expect(defaultLane({ lanes })).toBe(0);
    lanes[0]!.isRisky = true;
    expect(defaultLane({ lanes }), 'a beam costs less than a star').toBe(1);
  });
});
