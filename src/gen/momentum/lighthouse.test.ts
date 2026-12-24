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

  it('has a road of gas from before the star round it to the gate', () => {
    const { mist } = leg;
    // The start is clear of it, and straight ahead it begins.
    expect(momentum.gasAt(mist!, START)).toBeNull();
    const [mouth] = mist![0]!.tube!.line;
    expect(mouth).toMatchObject({ x: START.x, y: START.y });
    expect(mouth!.z).toBeLessThan(600);
    // From there on there is gas all the way from buoy to buoy.
    const road = [mouth!, ...leg.guide.filter((buoy) => buoy.z > mouth!.z)];
    road.slice(1).forEach((buoy, i) => {
      const last = road[i]!;
      // It bends out a little before the gate, for ships that drift.
      for (const k of i === road.length - 2 ? [0.25, 0.5] : [0.25, 0.5, 0.75, 1]) {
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

  it('lets a ship arrive far from everything solid, and by itself where the course begins', () => {
    const { middle, before, radius, course, up, own } = leg.arrival;
    const right = [
      up[1] * course[2] - up[2] * course[1],
      up[2] * course[0] - up[0] * course[2],
      up[0] * course[1] - up[1] * course[0],
    ];
    const placeAt = (x: number, y: number): Place => {
      const on = (i: number) =>
        middle[i]! - before * course[i]! + radius * (x * right[i]! + y * up[i]!);
      return { x: on(0), y: on(1), z: on(2) };
    };
    expect(Math.hypot(own.right, own.up)).toBeLessThanOrEqual(1);
    expect(apart(placeAt(own.right, own.up), START)).toBeLessThan(1e-6);
    for (let turn = 0; turn < 360; turn += 5)
      for (const out of [0, 0.25, 0.5, 0.75, 1]) {
        const angle = (turn * Math.PI) / 180;
        const p = placeAt(out * Math.cos(angle), out * Math.sin(angle));
        for (const rock of rocks) expect(apart(p, rock) - rock.radius).toBeGreaterThanOrEqual(1200);
      }
  });

  it('has its gate square to the way in, on the side that the whirlpool turns to', () => {
    const { at } = leg.gates[0]!.light!;
    const { course } = leg.arrival;
    const to = [gate.x - star.x, gate.y - star.y, gate.z - star.z];
    const far = Math.hypot(...to);
    expect(
      Math.abs(to[0]! * course[0] + to[1]! * course[1] + to[2]! * course[2]) / far,
    ).toBeLessThan(0.05);
    // About a thousand cu from the brightest light.
    expect(far - at).toBeGreaterThan(900);
    expect(far - at).toBeLessThan(1100);
    // Behind the star the gas flows to the side where the gate is.
    const { flow } = momentum.gasAt([leg.mist!.find((m) => m.disc)!], {
      x: star.x,
      y: star.y,
      z: star.z + 340,
    })!;
    expect(flow[0] * to[0]! + flow[1] * to[1]!).toBeGreaterThan(0);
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
