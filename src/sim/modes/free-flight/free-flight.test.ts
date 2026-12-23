import { describe, expect, it } from 'vitest';
import type { ShipInput } from '../../flight/index';
import type { WorldMap } from '../../map/index';
import { createFreeFlight, stepFreeFlight } from './index';

const COAST: ShipInput = {
  engine: 'rocket',
  pitch: 0,
  yaw: 0,
  roll: 0,
  thrust: false,
  boost: false,
  dodge: false,
  dirX: 0,
  dirY: 0,
};
const rock = (y: number, z: number) => ({ x: 0, y, z, radius: 20, vx: 0, vy: 0, vz: 0 });
const MAP: WorldMap = {
  length: 1000,
  rocks: [rock(-30, 200), rock(0, 500)],
  wisps: [],
  orbs: [],
  gates: [{ x: 0, y: 0, z: 300, radius: 50 }],
  destination: { x: 0, y: 0, z: 400, radius: 50 },
  bounds: { x: [-500, 500], y: [-500, 500], z: [-100, 1000] },
};

describe('free flight', () => {
  it('flies the map of any mode without an end', () => {
    const s = createFreeFlight(MAP);
    s.dodgeReady = 0.1;
    const told: string[] = [];
    for (let i = 0; i < 120 * 200; i++) {
      stepFreeFlight(s, COAST);
      told.push(...s.events.map((e) => e.type));
      if (told.length === 1) expect(s.dodgeReady).toBe(1);
    }
    expect(told.slice(0, 3)).toEqual(['pass', 'target', 'surface']);
    expect(s.seconds).toBeCloseTo(200, 6);
  });
});
