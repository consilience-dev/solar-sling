import { describe, expect, it } from 'vitest';
import type { Rng } from '@/contracts/core-api';
import type { BodySpec, SystemSpec } from '@/contracts/system';
import { hypot, makeRng, TAU, tanh } from '@/core';
import { castBody } from './cast';
import {
  chainThrough,
  gainOf,
  type HubChainOptions,
  type HubChains,
  hubChains,
  isGoodLink,
  linkAt,
  meetTime,
  parSpeed,
} from './hubs';
import {
  addBody,
  addPair,
  circular,
  createDraft,
  type Draft,
  gainUnit,
  makeBarycentre,
  makeCompact,
  makeStar,
} from './kit';
import { closestApproach } from './rails';
import { TABLES } from './tables';
import { sampleNode, sampleParams } from './testing';

const T = TABLES.chain;
const SEEDS = 100;
/** Many seeds on a shared machine. */
const LIMIT_MS = 120_000;
const CAST = { planet: 5, asteroid: 3, comet: 2, wreck: 1 };

type Sample = { d: Draft; rng: Rng; hubs: BodySpec[]; o: HubChainOptions };

const star = (rng: Rng, name: string, radius: number) =>
  makeStar(rng, { name, radius, tempK: 5000, mass: 1 });

function start(id: 'whiteDwarf' | 'triple' | 'cluster', seed: number, radius: [number, number]) {
  const rng = makeRng(seed * 7919 + 17);
  const p = sampleParams(sampleNode(id, seed, (seed % 3) / 2));
  const d = createDraft(rng, p, id, { radius: rng.range(...radius) });
  const make: HubChainOptions['make'] = (slot) => castBody(d, rng, slot, CAST);
  return { rng, d, make, beta: (share: number) => tanh(share * gainUnit(p)) };
}

function dwarf(seed: number, moving: boolean): Sample {
  const { rng, d, make, beta } = start('whiteDwarf', seed, [430, 460]);
  const orbit = moving ? circular(40, beta(0.3), rng.range(0, TAU), d.dir) : null;
  const hub = addBody(d, makeCompact(rng, 'whiteDwarf', { name: 'W', mass: 0.6 }), -1, orbit);
  const o: HubChainOptions = {
    make,
    via: [hub.id],
    orbits: [{ a: [100, 200], loop: [14, 24] }],
    count: [2, 4],
    maxOff: T.diveOff[0],
    shells: { least: 250, inner: [1, 2] },
  };
  return { d, rng, hubs: [hub], o };
}

function triple(seed: number): Sample {
  const { rng, d, make, beta } = start('triple', seed, [570, 620]);
  const right = rng.range(-1, 0);
  const angle = d.dir > 0 ? right : TAU / 2 - right;
  const drift = beta(0.05);
  const third = addBody(d, star(rng, 'C', 11), -1, circular(200, drift, angle, d.dir));
  const buoy = addBody(
    d,
    makeBarycentre(rng, 'AB'),
    -1,
    circular(150, (drift * 150) / 200, angle + TAU / 2, d.dir),
  );
  const pair = addPair(d, star(rng, 'A', 14), star(rng, 'B', 12), {
    separation: 80,
    massRatio: 0.8,
    relBeta: 2 * beta(0.25),
    angle: rng.range(0, TAU),
    parent: buoy.id,
  });
  const o: HubChainOptions = {
    make,
    via: [third.id, pair[0].id, pair[1].id],
    visit: 2,
    switchAnywhere: true,
    orbits: [
      { parent: buoy.id, a: [90, 180] },
      { parent: third.id, a: [60, 180] },
      { parent: buoy.id, a: [115, 220], loop: [14, 24] },
      { parent: third.id, a: [80, 200], loop: [14, 24] },
      { a: [270, 420], loop: [14, 24] },
      { a: [270, 430] },
    ],
    count: [4, 6],
    maxOff: T.diveOff[0],
    shells: { least: 445, outer: [3, 3], outerOnly: true, openLane: true },
  };
  return { d, rng, hubs: [third, ...pair], o };
}

function cluster(seed: number): Sample {
  const { rng, d, make, beta } = start('cluster', seed, [640, 680]);
  const hubs = Array.from({ length: 7 }, (_, i) => {
    const dir = rng.chance(0.3) ? -d.dir : d.dir;
    const orbit = circular(
      d.radius - 212 - 49 * i,
      beta(rng.range(0.12, 0.18)),
      rng.range(0, TAU),
      dir as 1 | -1,
    );
    return addBody(d, star(rng, `S${i}`, rng.range(9, 10)), -1, orbit);
  });
  const ids = hubs.map((b) => b.id);
  const o: HubChainOptions = {
    make,
    via: ids,
    aim: ids,
    visit: 4,
    switchAnywhere: true,
    orbits: [{ a: [d.radius - 164, d.radius - 156] }],
    count: [1, 1],
    shells: {
      least: d.radius - 126,
      // Keeps the gates low, so that the first new body is in reach.
      bands: [[d.radius - 126, d.radius - 60]],
      outer: [4, 4],
      outerOnly: true,
      openLane: true,
    },
  };
  return { d, rng, hubs, o };
}

/** Everything a chain promises, measured again from the finished bodies. */
function problems(d: Draft, chains: HubChains, hubs: readonly BodySpec[]): string[] {
  const bad: string[] = [];
  const speed = parSpeed(d);
  // Links between two shells are the business of layChains.
  const last = Math.max(...[...chains.gates, ...chains.outer].map((b) => b.id));
  const start = chains.inner.findIndex((b) => b.id > last || hubs.includes(b));
  const way = [chains.gates.at(-2)!, ...chains.inner].slice(start);
  const links = way.slice(1).map((q, i) => [way[i]!, q] as const);
  links.push([chains.switchFrom, chains.crossing]);
  for (const [p, q] of links) {
    const leave = chains.times.get(p.id)! + T.holdSeconds;
    const t = meetTime(d, p.id, q.id, leave, speed);
    const isLast = q === chains.crossing;
    if (!isLast && Math.abs(t - chains.times.get(q.id)!) > 0.05) bad.push(`late at ${q.name}`);
    const link = linkAt(d, p.id, q.id, t, leave);
    // Links between new bodies on the way down may turn further, like the dives of the shells.
    const known = [p, q].some((b) => hubs.includes(b)) || isLast;
    if (!isGoodLink(link, known ? T.maxOff + 1e-9 : T.diveOff[0])) {
      bad.push(`${p.name} to ${q.name}: ${link.gap.toFixed(1)} su, ${link.off.toFixed(2)} rad`);
    }
  }
  const anchors = d.bodies.filter((b) => b.anchor);
  if (anchors.length < 9 || anchors.length > 14) bad.push(`${anchors.length} bodies`);
  const gains = anchors.map((b) => gainOf(d, b));
  const sum = gains.reduce((s, g) => s + g, 0);
  if (Math.abs(sum - T.gain) > 0.02) bad.push(`gain ${sum.toFixed(3)}`);
  if (Math.max(...gains) > T.most + 1e-6) bad.push(`one gives ${Math.max(...gains).toFixed(3)}`);
  for (const a of anchors) {
    for (const b of anchors) {
      if (b.id <= a.id) continue;
      const near = closestApproach(d as unknown as SystemSpec, a.id, b.id);
      if (near < a.anchor!.ringRadius + b.anchor!.ringRadius) bad.push(`${a.name} on ${b.name}`);
    }
  }
  return bad;
}

const CASES: Array<[string, (seed: number) => Sample, number]> = [
  ['a white dwarf at rest', (s) => dwarf(s, false), 1],
  ['a white dwarf that moves', (s) => dwarf(s, true), 1],
  ['two drifting hubs', triple, 2],
  ['seven stars on orbits of their own', cluster, 4],
];

describe('hubChains', () => {
  it.each(CASES)(
    'leads through %s',
    (name, sample, least) => {
      let found = 0;
      const began = performance.now();
      for (let seed = 0; seed < SEEDS; seed++) {
        const { d, rng, hubs, o } = sample(seed);
        const before = d.bodies.length;
        const chains = hubChains(d, rng, o);
        if (!chains) {
          expect(d.bodies.length).toBe(before);
          continue;
        }
        found++;
        const onWay = chains.inner.filter((b) => hubs.includes(b));
        expect(onWay.length, `${name} ${seed}`).toBeGreaterThanOrEqual(least);
        expect(problems(d, chains, hubs), `${name} ${seed}`).toEqual([]);
      }
      const ms = (performance.now() - began) / SEEDS;
      console.log(`${name}: ${found} of ${SEEDS}, ${ms.toFixed(0)} ms each with checks`);
      expect(found / SEEDS).toBeGreaterThan(0.9);
    },
    LIMIT_MS,
  );
});

describe('linkAt', () => {
  it('sees both bodies where they are at the time', () => {
    const { d, rng } = start('triple', 1, [650, 650]);
    d.dir = 1;
    const a = addBody(d, star(rng, 'A', 10), -1, circular(100, 0.1, 0, 1));
    const b = addBody(d, star(rng, 'B', 10), -1, circular(100, 0.1, TAU / 4, 1));
    const { gap, off } = linkAt(d, a.id, b.id, 0);
    expect(gap).toBeCloseTo(hypot(100, 100) - 44, 6);
    // 45 degrees inward of its motion, less the half width of the ring.
    expect(off).toBeCloseTo(TAU / 8 - 0.1562, 3);
    // Partners on one orbit keep their link.
    expect(linkAt(d, a.id, b.id, 40).off).toBeCloseTo(off, 6);
  });
});

it('leaves the draft as it was when there is no way', () => {
  const { d, rng, hubs, o } = dwarf(3, true);
  const before = JSON.stringify(d.bodies);
  const from = hubs[0]!.id;
  // Nothing can orbit out there.
  const orbits = [{ a: [2000, 2100] as [number, number] }];
  expect(chainThrough(d, rng, { ...o, orbits, from, t: 0, via: [], to: [from] })).toBeNull();
  expect(JSON.stringify(d.bodies)).toBe(before);
});
