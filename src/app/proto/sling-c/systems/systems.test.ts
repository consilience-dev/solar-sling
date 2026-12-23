import { describe, expect, it } from 'vitest';
import type { PickupSpec } from '@/contracts';
import { atanh, hypot, makeRng, PI } from '@/core';
import { transit } from '@/sim';
import { enterSystem, newRun, step } from '../sim';
import { flySystem } from '../sim/pilots';
import { rockAt } from '../sim/rocks';
import { TUNING as RULES } from '../tuning';
import { dangerSling, homeSling, slingSystem } from '.';
import { along, fly, idle, releaseOnAim } from './pilots';

const { transitSim, validateSpec } = transit;
const DANGERS = 16;
/** The clock the flight times are laid out for. The page can change the real one at any time. */
const AGREED_BASE = 1.6;
// With the engine on, a board has everything: fuel too.
RULES.pure = false;
const systems = [
  homeSling('Next'),
  ...Array.from({ length: DANGERS }, (_, seed) => dangerSling(seed, 'Next', 'Here')),
];
const held = (i: number) => systems[i]!.spec.bodies.filter((b) => b.anchor);
const ids = (i: number, ...roles: string[]) =>
  systems[i]!.bodies.flatMap((b, id) => (b?.role && roles.includes(b.role) ? [id] : []));
const ways = (i: number) => ({ safe: ids(i, 'start', 'outer'), fast: ids(i, 'start', 'inner') });

describe('systems of the slingshot prototype', () => {
  it('have 5 to 8 bodies to hold, and arcs of one kind, fuel or boost', () => {
    systems.forEach(({ spec, bodies }, i) => {
      // The validator looks at whole orbits. These run inward for as long as anyone stays, some five minutes.
      const broken = validateSpec(spec).filter((line) => !line.includes('leaves the stage disc'));
      expect(broken, `${i}`).toEqual([]);
      expect(bodies).toHaveLength(spec.bodies.length);
      expect(held(i).map((b) => b.id)).toEqual(ids(i, 'start', 'outer', 'inner'));
      expect(held(i).length).toBeGreaterThanOrEqual(5);
      expect(held(i).length).toBeLessThanOrEqual(8);
      const kindsAt = (pickups: readonly PickupSpec[]) => new Set(pickups.map((k) => k.kind));
      for (const b of held(i))
        expect(kindsAt(spec.pickups.filter((k) => k.body === b.id)).size).toBeLessThanOrEqual(1);
      if (i > 0) expect(kindsAt(spec.pickups)).toEqual(new Set(['fuel', 'boost']));
    });
  });

  it('put the richest arc of each kind at the shortest line of the inner chain', () => {
    systems.forEach(({ spec }, i) => {
      if (i === 0) return;
      for (const kind of ['fuel', 'boost'] as const) {
        const count = (id: number) =>
          spec.pickups.filter((k) => k.kind === kind && k.body === id).length;
        const richest = held(i).reduce((a, b) => (count(b.id) > count(a.id) ? b : a));
        expect(ids(i, 'inner')).toContain(richest.id);
        const arc = spec.pickups.filter((k) => k.kind === kind && k.body === richest.id);
        for (const k of arc) expect(k.r).toBeLessThan(1.2 * richest.anchor!.minRadius);
      }
    });
  });

  it('are the same for the same seed, and each gate names the system behind it', () => {
    expect(slingSystem(3, 7)).toEqual(slingSystem(3, 7));
    expect(slingSystem(3, 7).spec.bodies).not.toEqual(slingSystem(4, 7).spec.bodies);
    expect(slingSystem(0, 1).spec.bodies).toEqual(slingSystem(0, 2).spec.bodies);
    for (let i = 0; i < 6; i++)
      expect(slingSystem(i, 7).gate.name).toBe(slingSystem(i + 1, 7).name);
    expect([slingSystem(0, 7).safe, slingSystem(1, 7).safe]).toEqual([true, false]);
  });

  it('keep all rings apart and inside the rim for a minute and a half', () => {
    const p = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };
    const q = { ...p };
    systems.forEach(({ spec }, i) => {
      for (let t = 0; t <= 90; t += 3)
        for (const a of held(i)) {
          transitSim.bodyState(spec, a.id, t, p);
          expect(hypot(p.x, p.y) + a.anchor!.ringRadius).toBeLessThan(spec.radius);
          for (const b of held(i).filter((o) => o.id > a.id)) {
            transitSim.bodyState(spec, b.id, t, q);
            const gap = hypot(p.x - q.x, p.y - q.y) - a.anchor!.ringRadius - b.anchor!.ringRadius;
            expect(gap, `system ${i}: ${a.id} and ${b.id} at ${t}`).toBeGreaterThan(0);
          }
        }
    });
  });

  it('block the straight line: whoever never holds is hit and earns nothing', () => {
    systems.forEach((s, i) => {
      const f = fly(s, idle);
      expect(f.hits.length, `system ${i}`).toBeGreaterThan(0);
      expect(i === 0 ? ['hot'] : ['hot', 'rock']).toContain(f.hits[0]);
      expect(f.stars).toBe(0);
    });
  });

  it('lead from ring to ring and out of the gate on every chain, slow and fast', () => {
    // Home is where a run starts. Nobody reaches the others that slowly.
    for (const speeds of [
      [0.31, 0.9],
      [0.6, 1.4],
      [0.31, 2.5],
    ]) {
      const lost: string[] = [];
      systems.forEach((s, i) => {
        const w = speeds[i === 0 ? 0 : 1]!;
        for (const [name, way] of Object.entries(ways(i))) {
          const f = fly(s, along(way), w);
          expect(f.firstGrab, `system ${i}`).toBeLessThan(3);
          const isClean =
            f.leads === 'gate' && f.hits.length === 0 && f.grabs.join() === way.join();
          if (!isClean) {
            lost.push(`${i} ${name}: ${f.grabs} ${f.hits} ${f.leads}`);
            continue;
          }
          expect(f.seconds, `system ${i} ${name}`).toBeLessThan(35);
          expect(f.longest, `system ${i} ${name}`).toBeLessThan(6);
          expect(f.stars, `system ${i} ${name}`).toBeGreaterThanOrEqual(1);
        }
      });
      // Now and then a rock stands in the only way during the one second in red. This pilot does not steer.
      expect(lost.filter((line) => line.startsWith('0 '))).toEqual([]);
      expect(lost.length, lost.join('\n')).toBeLessThan(0.06 * 2 * systems.length);
    }
  }, 120_000);

  it('lead on from the aim: a full sling let go along the motion reaches the next ring', () => {
    const missed: string[] = [];
    let count = 0;
    systems.slice(0, 7).forEach((s, i) => {
      // Letting go of the start along its motion leads to the safe chain. The fast one is a choice off to the side.
      const { safe, fast } = ways(i);
      for (const way of [safe, fast.slice(1)])
        way.forEach((id, k) => {
          for (const beta of i === 0 ? [0.3, 0.5, 0.7] : [0.3, 0.6, 0.9, 0.99])
            for (const side of [1, -1] as const) {
              const t = 4 + 5 * (way === safe ? k : k + 1);
              const { leads, seconds } = releaseOnAim(s, { id, w: atanh(beta), t, side });
              const at = `${i}: ${id} at ${beta}: ${leads} after ${seconds}`;
              count++;
              if (leads !== (way[k + 1] ?? 'gate')) missed.push(at);
              // Nothing to do for more than four seconds is boring. The first sling already passes 50%.
              else if (i === 0 && beta >= 0.5)
                expect((seconds * RULES.clock.base) / AGREED_BASE, at).toBeLessThan(4);
            }
        });
    });
    expect(missed.filter((line) => line.startsWith('0:'))).toEqual([]);
    // What is left are rocks in the way.
    expect(missed.filter((line) => !line.includes('hit'))).toEqual([]);
    expect(missed.length, missed.join('\n')).toBeLessThan(0.04 * count);
  }, 120_000);

  it('keep rocks out of the circle of a wound line, where nobody can dodge', () => {
    const p = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };
    const q = { ...p };
    systems.forEach(({ spec }, i) => {
      for (const h of spec.hazards) {
        if (h.kind !== 'belt') continue;
        for (let t = 0; t <= 60; t++)
          for (const b of held(i)) {
            transitSim.bodyState(spec, b.id, t, p);
            transitSim.bodyState(spec, h.body, t, q);
            for (const k of h.rocks) {
              const at = rockAt(h, k, t);
              const gap = hypot(p.x - q.x - at.x, p.y - q.y - at.y) - k.radius;
              expect(gap / b.anchor!.ringRadius, `system ${i}: ${b.id} at ${t}`).toBeGreaterThan(
                0.7,
              );
            }
          }
      }
    });
  });

  it('are another board every time', () => {
    for (let seed = 0; seed < 10; seed++) {
      const run = [1, 2, 3, 4, 5].map((i) => slingSystem(i, seed));
      const count = (i: number, role: string) =>
        run[i]!.bodies.filter((b) => b?.role === role).length;
      run.forEach((s, i) => {
        expect(Math.abs(s.gate.bearing)).toBeGreaterThan(0.35);
        expect(Math.abs(s.gate.bearing)).toBeLessThan(PI / 2 - s.gate.half);
        for (const role of ['outer', 'inner']) {
          expect(count(i, role)).toBeGreaterThanOrEqual(2);
          expect(count(i, role)).toBeLessThanOrEqual(4);
        }
        // From one to the next the gate changes sides, and the star its place or its size.
        const before = run[i - 1];
        if (before) expect(s.gate.bearing * before.gate.bearing).toBeLessThan(0);
      });
      const stars = run.map(({ spec }) =>
        spec.bodies[0]!.orbit ? 'off' : spec.bodies[0]!.heat!.radius > 90 ? 'big' : 'plain',
      );
      expect(new Set(stars.slice(0, 3)).size).toBe(3);
      const rocks = run.map(({ spec }) => (spec.hazards[0]!.body === 0 ? 'belt' : 'clump'));
      expect(new Set(rocks).size).toBe(2);
      const safeSides = run.map((s) => {
        const first = s.bodies.findIndex((b) => b?.role === 'outer');
        return (
          transitSim.bodyState(s.spec, first, 0, { x: 0, y: 0, vx: 0, vy: 0, radius: 0 }).x > 0
        );
      });
      expect(new Set(safeSides).size).toBe(2);
    }
  });

  it('show green for the fast way too, in the hold of the first world', () => {
    systems.forEach((system, i) => {
      const s = enterSystem(system, { ...newRun(), w: 1.4 });
      const fast = ids(i, 'inner')[0];
      let green = 0;
      while (s.outcome === null && s.log.every((e) => e.type !== 'snap')) {
        step(s, { hold: true, boost: false, steer: 0 });
        if (s.hold.full && s.hold.leadsTo === fast) green++;
      }
      expect(green, `system ${i}`).toBeGreaterThan(1);
    });
  });

  it('never let a rock onto the safe way', () => {
    const lost = systems.flatMap((s, i) => {
      const f = fly(s, along(ways(i).safe), i === 0 ? 0.31 : 1.4);
      return f.hits.length > 0 || f.leads !== 'gate' ? [`${i}: ${f.grabs} ${f.hits}`] : [];
    });
    expect(lost).toEqual([]);
  }, 60_000);

  it('show home one good way through', () => {
    expect(systems[0]!.route).toEqual(ways(0).safe);
  });

  it('cost a casual player something in many systems, and the ship only in some', () => {
    const flights = systems.slice(1).flatMap((s, i) =>
      [1, 2].map((k) => {
        const rng = makeRng(10 * i + k);
        // As in a later system of a run: with hull, wall, fuel and boost.
        return flySystem(s, { ...newRun(), system: 3, w: 1.4 }, 'casual', () => rng.float());
      }),
    );
    const share = (is: (f: (typeof flights)[number]) => boolean) =>
      flights.filter(is).length / flights.length;
    expect(share((f) => f.hits.length > 0)).toBeGreaterThan(0.35);
    expect(share((f) => f.outcome !== 'exited')).toBeLessThan(0.45);
  }, 60_000);
});
