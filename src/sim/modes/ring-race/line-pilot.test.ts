import { describe, expect, it } from 'vitest';
import type { momentum as api } from '@/sim';
import { momentum } from '@/sim';

const far = 20_000;
/** Empty space, with a goal that nobody reaches. */
const leg: api.FlightLeg = {
  ...{ seed: 0, length: far, isSafe: true, rocks: [], wisps: [], orbs: [], gates: [], mist: [] },
  bounds: { x: [-far, far], y: [-far, far], z: [-far, far] },
  destination: { x: 0, y: 0, z: far, radius: 10 },
} as unknown as api.FlightLeg;

/** Straight ahead, and then square to the right. */
const corner = (sling: boolean): api.Line => ({
  stops: [
    { x: 0, y: 0, z: 1500, speed: 400, sling },
    { x: 6000, y: 0, z: 1500, speed: 400 },
  ],
});

function fly(line: api.Line, seconds: number) {
  const ship = { ...momentum.FLIGHT_TUNING, keelBite: 0, startFuel: 100, startCharges: 0 };
  const s = momentum.createFlight(leg, 0.8, ship);
  const pilot = momentum.linePilot(line);
  while (s.seconds < seconds) momentum.stepFlight(s, pilot(s), 1 / 120);
  return s;
}

describe('linePilot', () => {
  it('swings where the line says so, once, and lets go on the way to the next place', () => {
    const [swung, plain] = [fly(corner(true), 9), fly(corner(false), 9)];
    expect([swung.slings, plain.slings]).toEqual([1, 0]);
    expect(swung.sling).toBeNull();
    // It is round the corner sooner, and farther along.
    expect(swung.vx).toBeGreaterThan(300);
    expect(swung.x).toBeGreaterThan(plain.x + 200);
  });
});
