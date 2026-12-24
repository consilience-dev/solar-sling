import { describe, expect, it } from 'vitest';
import { momentum } from '@/sim';
import { addPull, flyMap, lampAt, type Pull, placeAt, rockAt } from '../map/index';
import {
  around,
  type Body,
  type BodySystem,
  balancePoint,
  bodyOf,
  CATALOGUE,
  type CatalogueId,
  closestOrbit,
  effectsOf,
  fallPath,
  horizonOf,
  LIGHT,
  layOut,
  lightOf,
  lightOrbit,
  lightSpeed,
  lobeOf,
  mergeSeconds,
  orbitApart,
  orbitSeconds,
  pullOf,
  SUN_GM,
  SYSTEMS,
  scaleFor,
  surfacePull,
  surfaceTo,
  tideOf,
  whereAt,
} from './index';

type Dir = [number, number, number];
const size = (a: Readonly<Dir>) => Math.hypot(...a);
const minus = (a: Readonly<Dir>, b: Readonly<Dir>): Dir => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const AU = 149_597_871;
const systems = Object.entries(SYSTEMS).map(([id, make]) => [id, make()] as const);

describe('the laws', () => {
  it('gives the known figures of the Sun, the Earth and black holes', () => {
    expect(surfacePull(CATALOGUE['yellow-star'].body)).toBeCloseTo(0.274, 3);
    expect(surfacePull(CATALOGUE['ocean-world'].body)).toBeCloseTo(0.0098, 4);
    expect(orbitSeconds(1, AU) / 86_400).toBeCloseTo(365.26, 1);
    expect(orbitApart(1, orbitSeconds(1, AU))).toBeCloseTo(AU, -2);
    expect(horizonOf(1)).toBeCloseTo(2.953, 2);
    expect(horizonOf(1, 1)).toBeCloseTo(2.953 / 2, 2);
    // Without spin: 3 horizons for gas, 1.5 for light. At full spin: 0.5 with it, and 4.5 and 2 against it.
    const h = horizonOf(1);
    for (const way of [1, -1] as const) {
      expect(closestOrbit(1, 0, way) / h).toBeCloseTo(3, 5);
      expect(lightOrbit(1, 0, way) / h).toBeCloseTo(1.5, 5);
    }
    expect(closestOrbit(1, 1, 1) / h).toBeCloseTo(0.5, 2);
    expect(closestOrbit(1, 1, -1) / h).toBeCloseTo(4.5, 5);
    expect(lightOrbit(1, 1, 1) / h).toBeCloseTo(0.5, 5);
    expect(lightOrbit(1, 1, -1) / h).toBeCloseTo(2, 5);
  });

  it('knows how much light the stars of the catalogue give', () => {
    const known: Partial<Record<CatalogueId, number>> = {
      ...{ 'red-dwarf': 0.0016, 'yellow-star': 1, 'white-star': 25.4, 'blue-giant': 120_000 },
      ...{ 'red-giant': 439, 'red-supergiant': 90_000, 'stripped-star': 170_000 },
      'white-dwarf': 0.026,
    };
    for (const [id, light] of Object.entries(known)) {
      expect(lightOf(bodyOf(id as CatalogueId)) / light, id).toBeGreaterThan(0.75);
      expect(lightOf(bodyOf(id as CatalogueId)) / light, id).toBeLessThan(1.25);
    }
  });

  it('finds where a pair balances', () => {
    expect(lobeOf(1)).toBeCloseTo(0.379, 3);
    expect(balancePoint(5, 5)).toBeCloseTo(0.5, 6);
    // The Earth and the Sun: 1.5 million km from the Earth.
    expect((1 - balancePoint(1, 1 / 332_946)) * AU).toBeCloseTo(1_492_000, -4);
  });
});

describe('systems', () => {
  it.each(systems)('%s: Newton agrees with the way every pair goes', (_, system) => {
    const { bodies, couples } = layOut(system);
    expect(couples.length).toBeGreaterThan(0);
    for (const { first, second, seconds } of couples) {
      const [a, b] = [bodies[first]!, bodies[second]!];
      const gm = pullOf(a.body.mass + b.body.mass, system.scale);
      const between = (t: number) => minus(whereAt(b, t), whereAt(a, t));
      for (const share of [0, 0.13, 0.4, 0.77]) {
        const t = share * seconds;
        const h = seconds * 1e-4;
        const [before, now, after] = [between(t - h), between(t), between(t + h)];
        const far = size(now);
        const bend = before.map((x, i) => (x - 2 * now[i]! + after[i]!) / (h * h)) as Dir;
        const pull = now.map((x) => (-gm * x) / (far * far * far)) as Dir;
        expect(size(minus(bend, pull)) / size(pull)).toBeLessThan(1e-3);
        // Nothing goes faster than light, and two bodies are never in each other.
        expect(size(minus(after, before)) / (2 * h)).toBeLessThan(0.7 * lightSpeed(system.scale));
        expect(far).toBeGreaterThan(a.radius + b.radius);
      }
    }
  });

  it.each(systems)('%s: balances at its middle, always', (_, system) => {
    const { bodies } = layOut(system);
    for (const t of [0, 3, 71]) {
      const sum = [0, 1, 2].map((i) =>
        bodies.reduce((s, b) => s + b.body.mass * whereAt(b, t)[i]!, 0),
      );
      const scale = bodies.reduce((s, b) => s + b.body.mass * size(whereAt(b, t)), 0);
      expect(size(sum as Dir) / scale).toBeLessThan(1e-9);
    }
  });

  it('builds a pair of pairs and a planet round them', () => {
    const star = (id: string) => bodyOf('yellow-star', id);
    const inner = (a: string, b: string) => ({
      pair: [star(a), star(b)] as const,
      apart: 0.1 * AU,
    });
    const system: BodySystem = {
      ...{ id: 'four', version: 1, scale: { km: 10_000, pace: 10_000 } },
      bodies: around({ pair: [inner('a', 'b'), inner('c', 'd')], apart: 2 * AU }, [
        bodyOf('gas-giant'),
        20 * AU,
      ]),
    };
    const { bodies, couples } = layOut(system);
    expect(bodies.map((b) => b.orbits.length)).toEqual([3, 3, 3, 3, 1]);
    expect(couples).toHaveLength(2);
    expect(size(minus(whereAt(bodies[0]!, 5), whereAt(bodies[1]!, 5)))).toBeCloseTo(
      (0.1 * AU) / 10_000,
      3,
    );
  });

  it('shows the first pair of black holes a moment before they met', () => {
    const { bodies, scale } = SYSTEMS['black-hole-pair']();
    if (!('pair' in bodies)) throw new Error('a pair');
    const [a, b] = bodies.pair as unknown as [Body, Body];
    expect(mergeSeconds(a.mass, b.mass, bodies.apart)).toBeLessThan(60);
    // Slowed down so much that a person can look.
    expect(1 / scale.pace).toBeGreaterThan(100);
  });
});

describe('what bodies do to a ship', () => {
  const flight = (system: BodySystem) => {
    const { rocks, pulls, lamps } = effectsOf(system);
    const at = { x: 0, y: 0, z: 0, radius: 100, name: 'x' };
    const leg = { ...momentum.makeLeg(1, 0), gates: [], wisps: [], orbs: [], destination: at };
    return { ...leg, rocks, pulls, lamps, bounds: undefined };
  };

  it('pulls toward where a body is now', () => {
    const system = SYSTEMS['white-dwarf-pair']();
    const { pulls, rocks } = effectsOf(system);
    for (const t of [0, 100, 250]) {
      const where = rockAt(rocks[0]!, t, [0, 0, 0]);
      const force: Dir = [0, 0, 0];
      addPull(pulls[0]!, { x: where[0], y: where[1] + 400, z: where[2] }, force, t);
      expect(Math.abs(force[0]) + Math.abs(force[2])).toBeLessThan(1e-9);
      expect(force[1]).toBeCloseTo(-pullOf(0.55, system.scale) / 160_000, 6);
    }
  });

  it('adds up the light of two stars, and one shades the other', () => {
    const { lamps, rocks } = effectsOf(SYSTEMS['white-dwarf-pair']());
    expect(lamps).toHaveLength(2);
    const [a, b] = rocks.map((r) => rockAt(r, 0, [0, 0, 0]));
    const over = { x: a![0], y: 900, z: a![2] };
    for (const lamp of lamps) expect(lampAt(lamp, over, rocks, 0)).toBeGreaterThan(0);
    const far = size(minus(a!, b!));
    const k = 1 + 700 / far;
    const behind = { x: b![0] + (a![0] - b![0]) * k, y: 0, z: b![2] + (a![2] - b![2]) * k };
    expect(lampAt(lamps[0]!, behind, rocks, 0)).toBeGreaterThan(0);
    expect(lampAt(lamps[1]!, behind, rocks, 0)).toBe(0);
  });

  it('charges a ship in a real flight, and moves with its map', () => {
    const leg = flight(SYSTEMS['white-dwarf-pair']());
    const s = momentum.createFlight(leg as never, 0);
    const hands = { ...{ pitch: 0, yaw: 0, roll: 0, thrust: false, boost: false }, dodge: false };
    for (let i = 0; i < 240; i++) {
      momentum.stepFlight(s, { ...hands, dirX: 0, dirY: 0, engine: 'rocket' } as never, 1 / 120);
    }
    const both = leg.lamps.reduce((sum, lamp) => sum + lampAt(lamp, s, leg.rocks, s.t), 0);
    expect(s.light).toBeCloseTo(both, 9);
    expect(s.charge).toBeGreaterThan(0);
  });

  const hole = (spin: number) => {
    const body = bodyOf('quiet-black-hole', 'hole', {
      ...{ radius: horizonOf(9.6, spin), spin: { axis: [0, 1, 0] as Dir, share: spin } },
    });
    return {
      ...{ id: 'hole', version: 1, scale: scaleFor({ mass: 9.6, radius: horizonOf(9.6) }, 100, 5) },
      bodies: body,
    } satisfies BodySystem;
  };

  it('has the closest orbit of a hole where it truly is', () => {
    const system = hole(0);
    const effects = effectsOf(system, { faintest: 1e-9 });
    // The momentum round the hole that a circle needs is least at the closest orbit.
    const need = (r: number) => {
      const a: Dir = [0, 0, 0];
      addPull(effects.pulls[0]!, { x: r, y: 0, z: 0 }, a);
      return r * Math.sqrt(-a[0] * r);
    };
    expect(need(300)).toBeLessThan(need(290));
    expect(need(300)).toBeLessThan(need(310));
  });

  it('lets a ship pass closer with the spin of a hole than against it, and never makes it faster', () => {
    const pass = (spin: number, side: 1 | -1) => {
      const system = hole(spin);
      const effects = effectsOf(system, { faintest: 1e-9 });
      const speed = 0.35 * lightSpeed(system.scale);
      const thing = { x: 900 * side, y: 0, z: -4000, velocity: [0, 0, speed] as Dir };
      const { places, every } = fallPath(thing, effects, 9000 / speed);
      let least = Number.POSITIVE_INFINITY;
      for (let i = 0; i < places.length; i += 3) {
        least = Math.min(least, Math.hypot(places[i]! + thing.x, places[i + 2]! + thing.z));
      }
      const n = places.length;
      const last = [places[n - 3]! - places[n - 6]!, places[n - 1]! - places[n - 4]!];
      return { least, speed: Math.hypot(...(last as [number, number])) / every / speed };
    };
    // The axis is +y, so +x moves toward -z: a ship toward +z at +x goes against it.
    const [against, along] = [pass(0.95, 1), pass(0.95, -1)];
    const still = pass(0, 1);
    expect(along.least).toBeGreaterThan(still.least);
    expect(against.least).toBeLessThan(still.least);
    const force: Dir = [0, 0, 0];
    const { whirl: _, ...plain } = effectsOf(hole(0.95)).pulls[0]! as Pull;
    const v: Dir = [130, -70, 220];
    const p = { x: 210, y: 90, z: -160 };
    addPull(effectsOf(hole(0.95)).pulls[0]!, p, force, 0, v);
    const bare: Dir = [0, 0, 0];
    addPull(plain, p, bare, 0, v);
    const push = minus(force, bare);
    expect(size(push)).toBeGreaterThan(0);
    expect(push[0] * v[0] + push[1] * v[1] + push[2] * v[2]).toBeCloseTo(0, 9);
  });

  it('lets a rock fall round two stars, the same in every flight', () => {
    const system = SYSTEMS['white-dwarf-pair']();
    const effects = effectsOf(system, { faintest: 1e-6 });
    const far = 9000;
    const round = Math.sqrt(pullOf(0.82, system.scale) / far);
    const thing = { x: far, y: 0, z: 0, velocity: [0, 0, -round] as Dir };
    const track = fallPath(thing, effects, 1500);
    expect(fallPath(thing, effects, 1500)).toEqual(track);
    for (const t of [0, 400, 1100, 1499]) {
      const at = placeAt({ ...thing, track }, t, [0, 0, 0]);
      expect(size(at) / far).toBeGreaterThan(0.85);
      expect(size(at) / far).toBeLessThan(1.15);
    }
  });

  it('ends a fall on the body it runs into', () => {
    const effects = effectsOf(SYSTEMS['white-dwarf-pair']());
    const [x, , z] = rockAt(effects.rocks[0]!, 0, [0, 0, 0]);
    const { places } = fallPath({ x, y: 700, z, velocity: [0, 0, 0] }, effects, 100);
    expect(places.length / 3).toBeLessThan(200);
  });

  it('is hit where a drawn-out star is seen, and its parts are known as such', () => {
    for (const id of ['white-dwarf-pair', 'touching-stars', 'shared-skin'] as const) {
      const system = SYSTEMS[id]();
      const { bodies, couples } = layOut(system);
      const { rocks } = effectsOf(system, { firstRock: 5 });
      const { first, second, apart } = couples[0]!;
      expect(rocks.length).toBeGreaterThan(bodies.length);
      expect(rocks.slice(0, bodies.length).every((r) => r.of === undefined)).toBe(true);
      for (const [i, k] of [
        [first, second],
        [second, first],
      ] as const) {
        const shape = tideOf(bodies[i]!, bodies[k]!, apart);
        if (!shape) continue;
        const { radius } = bodies[i]!;
        const parts = rocks.filter((r, n) => n === i || r.of === 5 + i);
        for (const t of [0, 77]) {
          const middle = rockAt(rocks[i]!, t, [0, 0, 0]);
          const x = minus(rockAt(rocks[k]!, t, [0, 0, 0]), middle).map((v) => v / apart);
          for (let a = 0; a <= 180; a += 5) {
            const [c, s] = [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)];
            // Over the pole, and along the orbit.
            for (const dir of [
              [0, 1, 0],
              [-x[2]!, 0, x[0]!],
            ]) {
              const r = surfaceTo(shape, c, dir[1] ? 0 : s, dir[1] ? s : 0);
              if (r * c > shape.neck) continue;
              const spot = middle.map((m, n) => m + radius * r * (c * x[n]! + s * dir[n]!)) as Dir;
              const over = Math.min(
                ...parts.map((p) => size(minus(spot, rockAt(p, t, [0, 0, 0]))) - p.radius),
              );
              expect(Math.abs(over) / radius, `${id} ${i} at ${a}`).toBeLessThan(0.045);
            }
          }
        }
      }
    }
  });

  it('adds no parts where nothing is drawn out, or when told not to', () => {
    expect(effectsOf(SYSTEMS['two-suns']()).rocks).toHaveLength(3);
    expect(effectsOf(SYSTEMS['black-hole-pair']()).rocks).toHaveLength(2);
    const { rocks } = effectsOf(SYSTEMS['white-dwarf-pair'](), { hasDrops: false });
    expect(rocks).toHaveLength(2);
  });

  it('does not let a star stand in its own light, however drawn out it is', () => {
    const { lamps, rocks } = effectsOf(SYSTEMS['white-dwarf-pair']());
    const light = lamps.find(({ rock }) => rock === 1)!;
    const [a, b] = rocks.map((r) => rockAt(r, 0, [0, 0, 0]));
    // Between the two, just off the tip.
    const at = (k: number) => b!.map((v, i) => v + (a![i]! - v) * k) as Dir;
    const [x, y, z] = at(0.55);
    expect(lampAt(light, { x, y, z }, rocks, 0)).toBeGreaterThan(0);
  });

  it('counts a touch and a close pass of a part as one of the whole star', () => {
    const { rocks } = effectsOf(SYSTEMS['white-dwarf-pair']());
    const still = rocks.map(({ orbits: _, ...r }, i) => {
      const [x, y, z] = rockAt(rocks[i]!, 0, [0, 0, 0]);
      return { ...r, x, y, z };
    });
    const [small, large] = [still[0]!, still[1]!];
    const toward = (small.x - large.x) / Math.abs(small.x - large.x);
    const wide: [number, number] = [-9000, 9000];
    const bounds = { x: wide, y: wide, z: wide };
    const fly = (off: number) => {
      const leg = { ...flight(SYSTEMS['two-suns']()), rocks: still, pulls: [], lamps: [], bounds };
      const s = momentum.createFlight(leg as never, 0);
      // Past the tip, square to the line between the two.
      const tip = still.reduce((most, r) => {
        return r.of === 1 ? Math.max(most, (r.x - large.x) * toward + r.radius) : most;
      }, 0);
      Object.assign(s, { x: large.x + toward * (tip + s.tuning.radius + off), y: 0, z: -300 });
      Object.assign(s, { vx: 0, vy: 0, vz: 270 });
      const hands = { ...{ pitch: 0, yaw: 0, roll: 0, thrust: false, boost: false }, dodge: false };
      const seen: { type: string; index?: number }[] = [];
      for (let i = 0; i < 240; i++) {
        const input = { ...hands, dirX: 0, dirY: 0, engine: 'rocket' } as never;
        flyMap(s, input, (e) => seen.push(e as never));
      }
      return seen.filter(({ type }) => type === 'crash' || type === 'pass');
    };
    expect(fly(-40)[0]).toMatchObject({ type: 'crash', index: 1 });
    const passes = fly(5).filter(({ type }) => type === 'pass');
    expect(passes).toMatchObject([{ index: 1 }]);
  });

  it('is plain data that can be sent and read back', () => {
    for (const [, system] of systems) {
      expect(JSON.parse(JSON.stringify(system))).toEqual(system);
      const effects = effectsOf(system);
      expect(JSON.parse(JSON.stringify(effects))).toEqual(effects);
    }
    expect(LIGHT / Math.sqrt(SUN_GM)).toBeGreaterThan(0);
  });
});
