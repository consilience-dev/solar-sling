import { describe, expect, it } from 'vitest';
import { momentum } from '@/sim';
import { GIANT_REACH } from './giants';
import { makeLighthouse } from './lighthouse';

const leg = makeLighthouse();
const { landmark: star, destination: gate, rocks, giants } = leg;
type Place = momentum.FlightPickup;
const apart = (a: Place, b: Place): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const START: Place = { x: 0, y: 0, z: 0 };

describe('makeLighthouse', () => {
  it('is plain data, the same every time', () => {
    expect(makeLighthouse()).toEqual(leg);
    expect(JSON.parse(JSON.stringify(leg))).toEqual(leg);
  });

  it('asks for the light of its star and nothing else', () => {
    expect(leg.gates).toHaveLength(1);
    const [only] = leg.gates;
    expect(only).toMatchObject({ x: star.x, y: star.y, z: star.z, radius: star.radius });
    expect(only!.light).toBeDefined();
    expect(gate.isShut).toBe(true);
    expect(leg.isSafe).toBe(true);
    expect(rocks[star.rock]).toMatchObject({ x: star.x, radius: star.radius });
    expect(rocks[star.rock]!.shove).toBeGreaterThan(0);
  });

  it('throws a ship that hits the star clear of it', () => {
    // The speed at which a ship on its surface gets away for good.
    const { pull, near } = leg.pulls![0]!;
    expect(rocks[star.rock]!.shove).toBeGreaterThan(Math.sqrt(2 * pull * near));
  });

  it('has a road of gas from the start round the star to the gate', () => {
    const { mist } = leg;
    expect(momentum.gasAt(mist!, START)!.thick).toBe(1);
    // From buoy to buoy there is gas all the way.
    leg.guide.forEach((buoy, i) => {
      const last = leg.guide[i - 1] ?? START;
      for (const k of [0.25, 0.5, 0.75, 1]) {
        const p = {
          x: last.x + k * (buoy.x - last.x),
          y: last.y + k * (buoy.y - last.y),
          z: last.z + k * (buoy.z - last.z),
        };
        expect(momentum.gasAt(mist!, p)?.thick ?? 0).toBeGreaterThan(0.4);
      }
    });
    // On both sides of the gate it drifts toward it.
    for (const side of [-1, 1]) {
      const [nx, ny, nz] = gate.normal;
      const p = {
        x: gate.x + side * 200 * nx,
        y: gate.y + side * 200 * ny,
        z: gate.z + side * 200 * nz,
      };
      const { flow } = momentum.gasAt(mist!, p)!;
      expect(side * (flow[0] * nx + flow[1] * ny + flow[2] * nz)).toBeLessThan(-30);
    }
  });

  it('has two streams from the star to the gate that are quicker than any engine', () => {
    for (const { tube, flow } of leg.mist!.slice(2, 4)) {
      expect(Math.max(...(flow as number[]))).toBeGreaterThan(momentum.FLIGHT_TUNING.topSpeed);
      const [first, last] = [tube!.line[0]!, tube!.line.at(-1)!];
      expect(apart(first, star)).toBeLessThan(star.radius + 250);
      expect(apart(last, gate)).toBeLessThan(700);
      // Neither lies in the way of whoever is on the road.
      expect(apart(first, leg.guide[0]!)).toBeGreaterThan(900);
    }
  });

  it('has its gate beyond the star, so that every way bends round it', () => {
    const [a, b] = [START, gate].map((p) => [p.x - star.x, p.y - star.y, p.z - star.z]);
    const turn = Math.acos(
      a!.reduce((sum, v, i) => sum + v * b![i]!, 0) / (Math.hypot(...a!) * Math.hypot(...b!)),
    );
    expect((turn * 180) / Math.PI).toBeGreaterThan(140);
  });

  it('has buoys along the road, clear of everything solid', () => {
    const { guide } = leg;
    expect(guide.at(-1)).toEqual({ x: gate.x, y: gate.y, z: gate.z });
    guide.forEach((buoy, i) => {
      expect(apart(buoy, guide[i - 1] ?? START)).toBeLessThan(450);
      for (const rock of rocks) expect(apart(buoy, rock)).toBeGreaterThan(rock.radius + 150);
    });
  });

  it('has a few big rocks to find the way by, off the road and clear of each other', () => {
    expect(giants.length).toBeGreaterThanOrEqual(3);
    expect(giants.length).toBeLessThanOrEqual(5);
    expect(new Set(giants.map((g) => g.kind)).size).toBe(3);
    // Every rock but the star belongs to one of them.
    expect(giants.flatMap((g) => g.rocks)).toEqual(rocks.map((_, i) => i).slice(1));
    for (const { kind, rocks: own } of giants) {
      for (const i of own) {
        const rock = rocks[i]!;
        const room = kind === 'rubble' ? GIANT_REACH.rubble * rock.radius : rock.radius;
        expect(momentum.gasAt(leg.mist!, rock)).toBeNull();
        expect(apart(rock, gate)).toBeGreaterThan(room + gate.radius + 100);
        expect(apart(rock, START)).toBeGreaterThan(room + 300);
        rocks.forEach((other, k) => {
          if (!own.includes(k)) expect(apart(rock, other)).toBeGreaterThan(room + other.radius);
        });
      }
    }
  });
});
