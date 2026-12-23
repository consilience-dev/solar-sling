import { describe, expect, it } from 'vitest';
import { PI } from '@/core';
import { TUNING as RULES } from '../tuning';
import { type BoardKnobs, boardKnobs, slingSystem } from '.';
import { waysOf } from './fair';
import { longWays } from './guards';
import { along, fly } from './pilots';

const SEEDS = 12;
const trips = Array.from({ length: SEEDS }, (_, seed) =>
  [0, 1, 2, 3, 4].map((i) => slingSystem(i, seed, boardKnobs(i))),
);
const rocksOf = (s: (typeof trips)[number][number]) =>
  s.spec.hazards.flatMap((h) => (h.kind === 'belt' ? h.rocks : []));
const way = (s: (typeof trips)[number][number], ...roles: string[]) =>
  s.bodies.flatMap((b, id) => (b?.role && roles.includes(b.role) ? [id] : []));

describe('systems laid out from the table of difficulty', () => {
  it('bring one new thing at a time: worlds, rocks, boost', () => {
    for (const trip of trips)
      trip.forEach((s, i) => {
        const has = (kind: string) => s.spec.pickups.some((p) => p.kind === kind);
        expect([rocksOf(s).length > 0, has('fuel'), has('boost')]).toEqual([i > 0, false, i > 1]);
      });
  });

  it('bring one new thing at a time with the engine on: worlds, rocks, fuel, boost', () => {
    RULES.pure = false;
    const engineTrips = trips.map((_, seed) => [0, 1, 2, 3, 4].map((i) => slingSystem(i, seed)));
    RULES.pure = true;
    for (const trip of engineTrips)
      trip.forEach((s, i) => {
        const has = (kind: string) => s.spec.pickups.some((p) => p.kind === kind);
        expect([rocksOf(s).length > 0, has('fuel'), has('boost')]).toEqual([i > 0, i > 1, i > 2]);
        expect(rocksOf(s).length).toBeLessThanOrEqual(boardKnobs(i).rocks);
      });
  });

  it('have a gate that narrows with every rung', () => {
    const widths = [0, 1, 2, 3, 4].map((rungs) =>
      Math.round((boardKnobs(2, rungs).gateHalf * 360) / PI),
    );
    expect(widths).toEqual([20, 16, 12, 10, 10]);
    for (let seed = 0; seed < SEEDS; seed++) {
      const knobs = boardKnobs(3, 3);
      expect(slingSystem(3, seed, knobs).gate.half).toBe(knobs.gateHalf);
    }
  });

  it('pay the same on every board, and clearly more on the fast way', () => {
    for (const s of trips.flat()) {
      const sum = (role: string) =>
        way(s, role).reduce((total, id) => total + s.bodies[id]!.value, 0);
      expect(sum('inner')).toBeGreaterThan(1.4 * sum('outer'));
      expect(s.best).toBeCloseTo(sum('start') + sum('inner'), 9);
    }
  });

  it('can be flown on both ways without steering, from slings alone', () => {
    const lost = trips.flatMap((trip, seed) =>
      trip.flatMap((s, i) =>
        ['outer', 'inner'].flatMap((role) => {
          const ids = way(s, 'start', role);
          const f = fly(s, along(ids), i === 0 ? 0.31 : 1.4);
          const isClean =
            f.leads === 'gate' && f.hits.length === 0 && f.grabs.join() === ids.join();
          return isClean ? [] : [`${seed}/${i} ${role}: ${f.grabs} ${f.hits} ${f.leads}`];
        }),
      ),
    );
    expect(lost).toEqual([]);
  }, 120_000);

  it('end most careless releases soon', () => {
    let open = 0;
    let all = 0;
    for (const s of trips.flatMap((trip) => trip.slice(1))) {
      const { lines, tried } = longWays(s);
      open += lines.length;
      all += tried;
    }
    expect(all).toBeGreaterThan(6 * waysOf(trips[0]![1]!).length);
    expect(open / all).toBeLessThan(0.14);
  });

  it('follow the table: no rocks or fuel when it says none', () => {
    const none: BoardKnobs = { ...boardKnobs(4), rocks: 0, fuel: 0, boost: 0 };
    const { board } = RULES;
    const before = board.gate.home;
    board.gate.home = 44;
    expect(slingSystem(0, 1).gate.half).toBeCloseTo((22 * PI) / 180, 9);
    board.gate.home = before;
    const s = slingSystem(4, 1, none);
    expect([rocksOf(s).length, s.spec.pickups.length]).toEqual([0, 0]);
    const rich = slingSystem(4, 1, { ...none, fuel: 24 });
    const inSafeArc = rich.spec.pickups.filter((p) => way(rich, 'outer').includes(p.body));
    expect(inSafeArc.reduce((sum, p) => sum + p.amount, 0)).toBeCloseTo(24, 9);
  });
});
