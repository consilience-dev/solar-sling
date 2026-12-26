import { describe, expect, it } from 'vitest';
import { momentum } from '@/sim';

const DT = 1 / 120;
const GRIP = 20;

/**
 * A ship in clear space that flies along z with its nose to x. A river of gas goes by where the knot lands, at `flow`
 * cu/s, against the ship below 0. It does not drag at the hull, so that only the line counts.
 */
function flying(speed: number, flow: number, change: Partial<momentum.FlightTuning> = {}) {
  const x = (speed - flow) ** 2 / 900;
  const river: momentum.FlightMist = {
    ...{ ...momentum.MIST, drag: 0, pull: 0 },
    tube: {
      line: [
        { x, y: 0, z: -4000 },
        { x, y: 0, z: 4000 },
      ],
      radius: 420,
    },
    flow: [flow, flow],
  };
  const leg = { ...momentum.makeLeg(3), wisps: [], orbs: [], rocks: [], mist: [river] };
  const bounds = { x: [-9000, 9000], y: [-9000, 9000], z: [-9000, 9000] } as const;
  const tuning: momentum.FlightTuning = {
    ...{ ...momentum.FLIGHT_TUNING, keelBite: 0, startFuel: 100, ceiling: 2400 },
    ...{ slingGrip: GRIP, slingPull: 2100, slingLong: true, slingFling: true },
    ...change,
  };
  const s = momentum.createFlight({ ...leg, bounds } as unknown as momentum.FlightLeg, 0.8, tuning);
  Object.assign(s, { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: speed, nose: [1, 0, 0] });
  return s;
}
const speedOf = (s: momentum.Flight) => Math.hypot(s.vx, s.vy, s.vz);
/** Flies on for so long, or until `done`. */
function fly(
  s: momentum.Flight,
  seconds: number,
  hands: Partial<momentum.FlightInput>,
  done: () => boolean = () => false,
): void {
  for (let i = 0; i < seconds / DT && !done(); i++)
    momentum.stepFlight(s, { ...momentum.idle(), ...hands }, DT);
}
/** Holds on until the ship has turned so far, degrees, as the map sees it or as the gas does. */
function swung(s: momentum.Flight, degrees: number, flow = 0): void {
  const angle = () => (Math.atan2(s.vx, s.vz - flow) * 180) / Math.PI;
  fly(s, 6, { sling: true }, () => (angle() < -5 ? angle() + 360 : angle()) >= degrees);
}

describe('a sling onto gas that moves', () => {
  it('is not in the race, not even among its settings', () => {
    expect(Object.keys(momentum.FLIGHT_TUNING)).not.toContain('slingFling');
  });

  it.each([-170, 170, 0])(
    'cuts its line for the speed through the gas at the knot, with gas at %i cu/s',
    (flow) => {
      const s = flying(580, flow);
      fly(s, DT, { sling: true });
      expect(s.sling!.thrown!).toBeCloseTo((580 - flow) ** 2 / 900, -1);
      expect(s.sling!.gas[2]).toBeCloseTo(flow, -1);
      // Without the switch it goes by the gas round the ship, and there is none.
      const old = flying(580, flow, { slingFling: undefined });
      fly(old, DT, { sling: true });
      expect(old.sling!.thrown!).toBeCloseTo(580 ** 2 / 900, 6);
    },
  );

  it('gains near twice the speed of the gas in a half turn against it, less what the gas takes, and never more', () => {
    for (const flow of [-80, -170, -260]) {
      const s = flying(580, flow);
      swung(s, 175, flow);
      const gain = speedOf(s) - 580;
      const most = -2 * flow * (GRIP / (GRIP + 1));
      expect(gain).toBeLessThan(most);
      // Of its energy through the gas a half turn costs a fifth.
      const left = (580 - flow) * Math.sqrt(1 - 4 / GRIP) - flow;
      expect(Math.abs(speedOf(s) - left)).toBeLessThan(25);
    }
  });

  it('takes the share of the energy that the turn costs, as counted in the gas', () => {
    const flow = -170;
    const s = flying(580, flow);
    swung(s, 72, flow);
    const through = Math.hypot(s.vx, s.vy, s.vz - flow);
    const share = 1 - (through / (580 - flow)) ** 2;
    const sine = Math.sin((36 * Math.PI) / 180);
    expect(Math.abs(share - (4 * sine * sine) / GRIP)).toBeLessThan(0.02);
  });

  it('costs speed where the gas goes with the ship', () => {
    const s = flying(580, 170);
    swung(s, 90, 170);
    expect(speedOf(s)).toBeLessThan(560);
  });

  it('leaves the speed over that of the engine to a ship in clear space, that it can turn and brake but not add to', () => {
    const after = (hands: Partial<momentum.FlightInput>, nose: momentum.Dir = [0, 0, 1]) => {
      const s = flying(720, 0);
      s.leg = { ...s.leg, mist: [] };
      s.nose = nose;
      s.up = [0, 1, 0];
      s.right = nose[2] === 1 ? [1, 0, 0] : [0, 0, -1];
      fly(s, 5, hands);
      return s;
    };
    expect(speedOf(after({}))).toBeCloseTo(720, 6);
    expect(speedOf(after({ thrust: true }))).toBeCloseTo(720, 6);
    const turned = after({ thrust: true }, [1, 0, 0]);
    expect(speedOf(turned)).toBeLessThanOrEqual(720 + 1e-6);
    expect(speedOf(turned)).toBeGreaterThan(719);
    expect(turned.vx).toBeGreaterThan(200);
    expect(speedOf(after({ reverse: true }))).toBeLessThan(600);
  });
});
