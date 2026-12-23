import { describe, expect, it } from 'vitest';
import type { BodySpec, SystemSpec } from '@/contracts/system';
import { atanh, hypot, makeRng } from '@/core';
import { transitSim } from '@/sim/transit';
import { ARCHETYPES } from './index';
import {
  addBody,
  addPair,
  aimBody,
  aimPair,
  circular,
  createDraft,
  gainTarget,
  keplerBeta,
  makeBarycentre,
  makeCompact,
  makePlanet,
  makeStar,
  parTime,
  placeOrbits,
  sizeToPar,
  TABLES,
} from './kit';
import { lootBudget, lootTotals } from './pickups';
import { orbitBeta } from './rails';
import { sampleNode, sampleParams } from './testing';

const where = (bodies: BodySpec[], id: number, t: number) =>
  transitSim.bodyState({ bodies } as SystemSpec, id, t, { x: 0, y: 0, vx: 0, vy: 0, radius: 0 });
const planets = (n: number, dir: 1 | -1 = 1): BodySpec[] => {
  const rng = makeRng(5);
  const d = { bodies: [] as BodySpec[] };
  addBody(d, makeStar(rng, { name: 'S', radius: 18, tempK: 5800, mass: 1 }));
  for (let i = 0; i < n; i++) {
    const a = 80 + 40 * i;
    const orbit = circular(a, keplerBeta(0.1, 80, a), i, dir);
    addBody(d, makePlanet(rng, { name: `P${i}`, class: 'rocky' }), -1, orbit);
  }
  return d.bodies;
};
const fastestFour = (bodies: BodySpec[]) =>
  bodies
    .flatMap((b) => (b.orbit ? [atanh(orbitBeta(b.orbit))] : []))
    .sort((x, y) => y - x)
    .slice(0, 4)
    .reduce((sum, w) => sum + w, 0);

describe('sizeToPar', () => {
  it('makes the four fastest rapidities add up to the target and keeps Kepler', () => {
    const bodies = planets(6);
    expect(sizeToPar(bodies, 0.5)).toBeCloseTo(0.5, 6);
    expect(fastestFour(bodies)).toBeCloseTo(0.5, 6);
    const [first, last] = [bodies[1]!.orbit!, bodies[6]!.orbit!];
    expect(orbitBeta(last) / orbitBeta(first)).toBeCloseTo(Math.sqrt(first.a / last.a), 9);
  });

  it('never passes the speed limit, even when the target is out of reach', () => {
    const bodies = planets(3);
    expect(sizeToPar(bodies, 50)).toBeLessThan(50);
    for (const b of bodies) if (b.orbit) expect(orbitBeta(b.orbit)).toBeLessThan(0.6);
  });

  it('asks for more from a node with a higher boost factor', () => {
    const p = sampleParams(sampleNode('sunlike', 1));
    const boosted = { ...p, node: { ...p.node, boostFactor: 2 } };
    expect(gainTarget(boosted)).toBeCloseTo(2 * gainTarget(p), 12);
  });
});

it('a pair stays opposite and balanced around its barycentre, even at the speed cap', () => {
  const rng = makeRng(3);
  const p = sampleParams(sampleNode('binary', 1));
  const d = createDraft(rng, p, 'binary', { radius: 600 });
  const centre = addBody(d, makeBarycentre(rng, 'X'), -1, circular(200, 0.05, 1, d.dir));
  const star = (name: string) => makeStar(rng, { name, radius: 15, tempK: 5000, mass: 1 });
  const [a, b] = addPair(d, star('A'), star('B'), {
    separation: 100,
    massRatio: 0.5,
    relBeta: 0.2,
    angle: 0.3,
    parent: centre.id,
  });
  sizeToPar(d.bodies, 5);
  aimBody(a, 2, 10);
  aimPair(a, b);
  for (const t of [0, 7, 90]) {
    const [c, pa, pb] = [centre, a, b].map((x) => where(d.bodies, x.id, t));
    expect(hypot(pa!.x - pb!.x, pa!.y - pb!.y)).toBeCloseTo(100, 6);
    expect((pa!.x + 0.5 * pb!.x) / 1.5).toBeCloseTo(c!.x, 6);
    expect((pa!.y + 0.5 * pb!.y) / 1.5).toBeCloseTo(c!.y, 6);
  }
});

describe('placeOrbits', () => {
  it('never lets rings touch, and drops what does not fit', () => {
    const rng = makeRng(9);
    for (let n = 0; n < 500; n++) {
      const rings = Array.from({ length: 8 }, () => rng.range(16, 40));
      const slots = { inner: rng.range(30, 60), outer: rng.range(200, 690), count: 8, minGap: 5 };
      const orbits = placeOrbits(rng, { ...slots, rings });
      orbits.forEach((a, i) => {
        const inside = i === 0 ? slots.inner : orbits[i - 1]! + rings[i - 1]!;
        expect(a - rings[i]! - inside).toBeGreaterThanOrEqual(slots.minGap - 1e-9);
      });
      expect(orbits.at(-1)! + rings[orbits.length - 1]!).toBeLessThanOrEqual(slots.outer + 1e-9);
      expect(orbits.length).toBeGreaterThan(0);
    }
  });
});

it.each([1, -1] as const)('aimBody puts a body at the angle on time (dir %i)', (dir) => {
  const bodies = planets(2, dir);
  aimBody(bodies[1]!, -0.7, 12.5);
  const at = where(bodies, 1, 12.5);
  expect(Math.atan2(at.y, at.x)).toBeCloseTo(-0.7, 9);
  expect(hypot(at.x, at.y)).toBeCloseTo(80, 9);
});

it('orbits move the way `dir` says', () => {
  for (const dir of [1, -1] as const) {
    const bodies = planets(1, dir);
    aimBody(bodies[1]!, 0, 0);
    expect(Math.sign(where(bodies, 1, 0.1).y)).toBe(dir);
  }
});

it('compact objects follow the construction table', () => {
  const rng = makeRng(1);
  const hole = makeCompact(rng, 'blackHole', { name: 'H', mass: 10, horizon: 8 });
  expect(hole.collide).toBe('horizon');
  expect(hole.anchor).toEqual({ ringRadius: 72, minRadius: 12.8 });
  expect(hole.decay!.iscoRadius).toBe(24);
  expect(hole.spin!.zoneRadius).toBe(36);
  expect(makeCompact(rng, 'neutronStar', { name: 'N', mass: 1.4 }).anchor).toEqual({
    ringRadius: 44,
    minRadius: 6,
  });
  expect(makeCompact(rng, 'whiteDwarf', { name: 'W', mass: 1 }).anchor).toEqual({
    ringRadius: 34,
    minRadius: 6,
  });
});

it('gives every planet class at least five palettes of valid colours', () => {
  for (const palettes of Object.values(TABLES.planetPalettes)) {
    expect(new Set(palettes.map((x) => x.join())).size).toBeGreaterThanOrEqual(5);
    for (const colour of palettes.flat()) expect(colour).toMatch(/^#[0-9a-f]{6}$/);
  }
});

it('offers more of what the map advertises', () => {
  const node = sampleNode('sunlike', 1);
  const plain = lootBudget(sampleParams({ ...node, preview: { ...node.preview, loot: [] } }));
  const rich = lootBudget(
    sampleParams({ ...node, preview: { ...node.preview, loot: ['fuel', 'exotic'] } }),
  );
  expect(plain).toEqual({ fuel: 25, snacks: 0.7, scrap: 35 });
  expect(rich.fuel).toBeGreaterThan(plain.fuel!);
  expect(rich.exotic).toBeGreaterThan(0);
  expect(lootTotals({ pickups: [] })).toEqual({});
});

it('aimFirstSwings puts a planet in both outer lanes of a Sun-like system at par speed', () => {
  for (let seed = 0; seed < 200; seed++) {
    const node = sampleNode('sunlike', seed, (seed % 5) / 4);
    const p = sampleParams(node);
    const s = ARCHETYPES.sunlike.generate(makeRng(node.seed), p);
    for (const lane of [0, 2]) {
      const x = s.entryLanes[lane]!.offset;
      const half = Math.sqrt(s.radius * s.radius - x * x);
      let caught = false;
      for (let y = -half; y < half && !caught; y++) {
        const t = parTime(p, y + half);
        caught = s.bodies.some((b) => {
          if (b.kind !== 'planet') return false;
          const at = where(s.bodies, b.id, t);
          return hypot(at.x - x, at.y - y) < b.anchor!.ringRadius;
        });
      }
      expect(caught, `seed ${seed}, lane ${lane}`).toBe(true);
    }
  }
});
