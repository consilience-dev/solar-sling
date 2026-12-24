import { describe, expect, it } from 'vitest';
import { layOut } from '../bodies/index';
import { buildTile, directionOf, Ground, TILE, tileCell } from '../ground/index';
import {
  asNode,
  cloudsOf,
  EARTH_MASS,
  liftOf,
  type PlanetBody,
  type PlanetSystem,
  type Sun,
  sizeOf,
  systemAt,
  type World,
  type WorldKind,
  worldOf,
  yearOf,
} from './index';

const SUN: Sun = { mass: 1, light: 1, kelvin: 5772, distance: 1, age: 4.6 };
/** Earths, km, AU, and shares of water and gas: all measured. */
const real = (
  mass: number,
  radius: number,
  distance: number,
  water: number,
  gas: number,
  more: Partial<PlanetBody> = {},
): World =>
  worldOf(
    { id: 'x', kind: 'planet', mass: mass * EARTH_MASS, radius, water, gas, seed: 5, ...more },
    { ...SUN, distance },
  );

const mercury = real(0.0553, 2440, 0.387, 0, 0);
const venus = real(0.815, 6052, 0.723, 2e-6, 0, { bar: 92 });
const earth = real(1, 6371, 1, 0.00023, 0, { type: 'earth', bar: 1 });
const moon = real(0.0123, 1737, 1, 0, 0, { kind: 'moon' });
const mars = real(0.107, 3390, 1.524, 2e-5, 0, { bar: 0.006 });
const europa = real(0.008, 1561, 5.2, 0.08, 0, { kind: 'moon', kneaded: 0.4 });
const titan = real(0.0225, 2575, 9.54, 0.4, 0, { kind: 'moon', bar: 1.5 });
const jupiter = real(317.8, 69_911, 5.2, 0.03, 0.9);
const pegasi = real(149, 90_000, 0.0527, 0.03, 0.9);
const saturn = real(95.2, 58_232, 9.54, 0.05, 0.8);

describe('the numbers of a real world give that world', () => {
  it('in kind', () => {
    const kinds = { mercury, venus, earth, moon, mars, europa, titan, jupiter, saturn, pegasi };
    expect(Object.fromEntries(Object.entries(kinds).map(([k, w]) => [k, w.kind]))).toEqual({
      ...{ mercury: 'bare', venus: 'cloudy', earth: 'temperate', moon: 'bare', mars: 'desert' },
      ...{ europa: 'icy', titan: 'icy', jupiter: 'giant', saturn: 'giant', pegasi: 'hotGiant' },
    } satisfies Record<string, WorldKind>);
  });

  it('in pull and warmth', () => {
    expect(earth.pull).toBeCloseTo(9.82, 1);
    expect(jupiter.pull).toBeCloseTo(25.9, 0);
    expect(earth.kelvin).toBeGreaterThan(280);
    expect(earth.kelvin).toBeLessThan(296);
    expect(venus.kelvin).toBeGreaterThan(650);
    expect(venus.kelvin).toBeLessThan(850);
    expect(Math.abs(mars.kelvin - 210)).toBeLessThan(12);
    expect(Math.abs(europa.kelvin - 102)).toBeLessThan(15);
    expect(earth.air!.density).toBeCloseTo(1.2, 1);
    expect(earth.air!.height).toBeCloseTo(8400, -3);
  });

  it('in who keeps air: the measured pressures left out', () => {
    const holds = (w: World) => w.holds;
    for (const without of [mercury, moon, europa]) expect(holds(without)).toBeLessThan(0.05);
    for (const w of [venus, earth, mars, titan]) expect(holds(w)).toBeGreaterThan(0.05);
    expect(holds(mars)).toBeLessThan(0.15);
  });

  it('in seas, ice and life', () => {
    expect(earth.sea).toBeGreaterThan(0.6);
    expect(earth.sea).toBeLessThan(0.8);
    expect(earth.hasLife).toBe(true);
    expect(earth.ice).toBeGreaterThan(0.05);
    expect(earth.ice).toBeLessThan(0.25);
    expect(mars.sea).toBe(0);
    expect(europa.ice).toBe(1);
  });

  it('in the clouds of the giants, and what the Galileo probe met', () => {
    const { decks, kelvin, rise, floats } = jupiter.gas!;
    expect(Math.abs(kelvin - 166)).toBeLessThan(8);
    expect(decks.map((d) => d.of)).toEqual(['ammonia', 'sulfide', 'water']);
    const bars = decks.map((d) => d.bar);
    for (const [i, bar] of [0.7, 2.2, 6].entries()) {
      expect(bars[i]! / bar).toBeGreaterThan(0.7);
      expect(bars[i]! / bar).toBeLessThan(1.4);
    }
    // 22 bar and 426 K, about 130 km under 1 bar.
    const at22 = (426 - kelvin) / rise;
    expect(at22).toBeGreaterThan(105);
    expect(at22).toBeLessThan(155);
    expect(floats.bar).toBeGreaterThan(60);
    expect(floats.bar).toBeLessThan(200);
    expect(floats.depth).toBeGreaterThan(150);
    // Colder Saturn has the same clouds, only deeper.
    expect(saturn.gas!.decks[0]!.bar).toBeGreaterThan(1.1);
    expect(saturn.gas!.decks[0]!.depth).toBeGreaterThan(decks[0]!.depth);
  });

  it('in size, from the mass alone', () => {
    const size = (mass: number, water: number, gas: number, k = 200) => sizeOf(mass, water, gas, k);
    const list: [number, number][] = [
      [size(1, 0, 0), 1],
      [size(0.107, 0, 0), 0.532],
      [size(0.0123, 0, 0), 0.273],
      [size(0.008, 0.08, 0), 0.245],
      [size(317.8, 0, 0.9), 10.97],
      [size(95.2, 0, 0.8), 9.14],
      [size(17.1, 0.6, 0.1), 3.86],
    ];
    for (const [made, measured] of list) {
      expect(made / measured).toBeGreaterThan(0.84);
      expect(made / measured).toBeLessThan(1.16);
    }
  });
});

describe('the ground of a made world', () => {
  const places = 3000;
  const shareOf = (w: World, test: (g: Ground) => boolean): number => {
    const g = new Ground({ ...w.ground!, maps: [] });
    const d: [number, number, number] = [0, 0, 0];
    let n = 0;
    for (let i = 0; i < places; i++) {
      // Even steps over the ball.
      const y = 1 - (2 * i + 1) / places;
      const r = Math.sqrt(1 - y * y);
      d[0] = r * Math.cos(i * 2.399963);
      d[1] = y;
      d[2] = r * Math.sin(i * 2.399963);
      g.height(...d, 20_000);
      if (test(g)) n++;
    }
    return n / places;
  };

  it('has as much sea as the world says, whatever its seed', () => {
    for (const seed of [5, 77, 1234, 90210]) {
      const w = real(1, 6371, 1, 0.00023, 0, { type: 'earth', bar: 1, seed });
      const share = shareOf(w, (g) => g.depth > 0);
      expect(Math.abs(share - w.sea)).toBeLessThan(0.16);
    }
  });

  it('is level where there is water, and never lower', () => {
    const g = new Ground({ ...earth.ground!, maps: [] });
    const d: [number, number, number] = [0, 0, 0];
    let wet = 0;
    for (let i = 0; i < 2000; i++) {
      directionOf(i % 6, Math.sin(i), Math.cos(i * 1.7), d);
      const h = g.height(...d, 50);
      expect(h).toBeGreaterThanOrEqual(earth.ground!.sea!);
      if (g.depth <= 0) continue;
      wet++;
      expect(h).toBe(earth.ground!.sea);
      expect(g.slope).toBe(0);
    }
    expect(wet).toBeGreaterThan(300);
  });

  it('cracks where it is ice, more so where it is kneaded', () => {
    const calm = real(0.008, 1561, 5.2, 0.08, 0, { kind: 'moon', kneaded: 0 });
    const cracked = (w: World) => shareOf(w, (g) => g.crack > 0.1);
    expect(cracked(europa)).toBeGreaterThan(cracked(calm));
    expect(cracked(europa)).toBeGreaterThan(0.05);
    expect(cracked(mars)).toBe(0);
  });

  it('comes in pieces that know their water', () => {
    const paint = earth.ground!.paint;
    const g = new Ground({ ...earth.ground!, maps: [] });
    let mixed = 0;
    for (let x = 0; x < 8; x++) {
      const { cover } = buildTile(g, paint, { face: 4, level: 3, x, y: 4 }, [0, 0, 1]);
      const water = cover.filter((_, i) => i % 4 === 2);
      if (water.some((v) => v > 200) && water.some((v) => v < 50)) mixed++;
    }
    expect(mixed).toBeGreaterThan(0);
    expect(tileCell(earth.radius, 3) * TILE.steps).toBeGreaterThan(1e6);
  });
});

describe('star systems by their address', () => {
  const names = Array.from({ length: 1200 }, (_, i) => `1-${(i * 7919 + 13).toString(36)}`);
  const all: PlanetSystem[] = names.map(systemAt);

  it('are the same each time, and all different', () => {
    expect(systemAt(names[7]!)).toEqual(all[7]);
    expect(new Set(all.map((s) => JSON.stringify(s.planets))).size).toBeGreaterThan(1100);
    expect(() => systemAt('9-abc')).toThrow();
    expect(() => systemAt('1-')).toThrow();
  });

  it('have the shares that surveys found', () => {
    const red = all.filter((s) => s.star.mass < 0.4);
    const suns = all.filter((s) => s.star.mass > 0.7 && s.star.mass < 1.3);
    expect(red.length / all.length).toBeGreaterThan(0.35);
    const close = (list: PlanetSystem[], from: number, to: number) =>
      list.reduce(
        (n, s) =>
          n +
          s.planets.filter(({ body, apart }) => {
            const r = body.radius / 6371;
            return yearOf(s.star, apart) < 30 && r >= from && r < to;
          }).length,
        0,
      ) / list.length;
    // Rocks outnumber small gas worlds by far at red dwarfs, and not at stars like the Sun.
    expect(close(red, 0.5, 1.7) / close(red, 1.9, 4)).toBeGreaterThan(3);
    expect(close(suns, 0.5, 1.7) / close(suns, 1.9, 4)).toBeLessThan(3);
    const giants = suns.filter((s) => s.planets.some((p) => (p.body.gas ?? 0) >= 0.5));
    expect(giants.length / suns.length).toBeGreaterThan(0.08);
    expect(giants.length / suns.length).toBeLessThan(0.3);
  });

  // Giants close to their star are too rare to count on here: 51 Pegasi b is checked above.
  it('hold every other kind of world, and orbits that never touch', () => {
    const kinds = new Set<WorldKind>();
    let [mild, alive] = [0, 0];
    for (const s of all) {
      let last = s.star.radius * 2;
      for (const { body, apart, moons } of s.planets) {
        expect(apart).toBeGreaterThan(last * 1.1);
        last = apart;
        expect(body.kelvin).toBeUndefined();
        const sun = {
          mass: s.star.mass,
          kelvin: s.star.kelvin!,
          light: 1,
          distance: 1,
          age: s.age,
        };
        const r = s.star.radius / 695_700;
        sun.light = r * r * (s.star.kelvin! / 5772) ** 4;
        sun.distance = apart / 1.495978707e8;
        for (const b of [body, ...moons.map((m) => m.body)]) {
          const w = worldOf(b, sun);
          kinds.add(w.kind);
          if (w.kind === 'temperate') mild++;
          if (w.hasLife) alive++;
          for (const n of [w.pull, w.kelvin, w.warmth, w.radius]) {
            expect(Number.isFinite(n)).toBe(true);
            expect(n).toBeGreaterThan(0);
          }
          expect(w.ground === null).toBe(w.gas !== null);
        }
      }
    }
    expect(alive / mild).toBeGreaterThan(0.4);
    expect(alive / mild).toBeLessThan(0.75);
    expect([...kinds].sort()).toEqual(
      ['bare', 'cloudy', 'desert', 'giant', 'icy', 'lava', 'temperate', 'ocean', 'smallGas'].sort(),
    );
  });

  it('go as nested pairs into a system of bodies', () => {
    const s = all.find((x) => x.planets.length > 3 && x.planets.some((p) => p.moons.length > 1))!;
    const { bodies } = layOut({
      ...{ id: s.address, version: 1, scale: { km: 1000, pace: 1000 } },
      bodies: asNode(s),
    });
    const count = s.planets.reduce((n, p) => n + 1 + p.moons.length, 1);
    expect(bodies).toHaveLength(count);
    expect(bodies[0]!.body).toBe(s.star);
  });
});

describe('clouds', () => {
  it('are there where there is a sea or deep gas, and nowhere else', () => {
    for (const w of [mercury, moon, mars, europa]) expect(cloudsOf(w)).toBeNull();
    expect(cloudsOf(earth)!.kind).toBe('weather');
    expect(cloudsOf(jupiter)!.kind).toBe('bands');
  });

  it('of Jupiter lie in the order that the chemistry gives, ammonia on top and water below', () => {
    const { layers } = cloudsOf(jupiter)!;
    expect(layers.map((l) => l.of)).toEqual(['ammonia', 'sulfide', 'water']);
    for (const [i, l] of layers.entries()) {
      expect(l.top).toBeGreaterThan(l.base);
      if (i > 0) expect(l.base).toBeLessThan(layers[i - 1]!.base);
    }
  });

  it('of the Earth begin over the ground and end below 15 km', () => {
    const [layer] = cloudsOf(earth)!.layers;
    expect(layer!.base).toBeGreaterThan(0.5);
    expect(layer!.top).toBeLessThan(15);
  });

  it('ride over highlands and lie low over the sea', () => {
    const lift = liftOf(earth, 32, 16);
    expect(Math.min(...lift)).toBe(0);
    expect(Math.max(...lift)).toBeGreaterThan(0.1);
    expect(Math.max(...lift)).toBeLessThanOrEqual(1);
  });
});
