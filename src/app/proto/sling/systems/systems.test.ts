import { describe, expect, it } from 'vitest';
import type { PickupSpec } from '@/contracts';
import { atanh, cos, hypot, makeRng, sin } from '@/core';
import { transit } from '@/sim';
import { TUNING as RULES } from '../tuning';
import { dangerSling, homeSling, slingSystem } from '.';
import { along, casual, fly, idle, releaseOnAim } from './pilots';

const { transitSim, validateSpec } = transit;
const DANGERS = 16;
/** The clock the flight times are laid out for. The page can change the real one at any time. */
const AGREED_BASE = 1.6;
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
      expect(kindsAt(spec.pickups)).toEqual(new Set(['fuel', 'boost']));
    });
  });

  it('put the richest arc of each kind at the shortest line of the inner chain', () => {
    systems.forEach(({ spec }, i) => {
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

  it('pay 0.2 to 0.25 on the outer chain and 0.3 to 0.35 near the star', () => {
    for (const b of systems.flatMap((s) => s.bodies)) {
      if (!b) continue;
      expect(b.value).toBeGreaterThanOrEqual(b.role === 'inner' ? 0.3 : 0.2);
      expect(b.value).toBeLessThanOrEqual({ inner: 0.35, start: 0.28 }[b.role as string] ?? 0.25);
    }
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
    systems.forEach(({ spec }, i) => {
      for (const h of spec.hazards) {
        if (h.kind !== 'belt') continue;
        for (let t = 0; t <= 60; t++)
          for (const b of held(i)) {
            transitSim.bodyState(spec, b.id, t, p);
            for (const k of h.rocks) {
              const angle =
                k.angle0 +
                (h.dir * h.angVelRef * t * h.rRef * Math.sqrt(h.rRef)) / (k.r * Math.sqrt(k.r));
              const gap = hypot(p.x - k.r * cos(angle), p.y - k.r * sin(angle)) - k.radius;
              expect(gap / b.anchor!.ringRadius, `system ${i}: ${b.id} at ${t}`).toBeGreaterThan(
                0.7,
              );
            }
          }
      }
    });
  });

  it('show home one good way through', () => {
    expect(systems[0]!.route).toEqual(ways(0).safe);
  });

  it('hurt a casual player in some dangerous systems, not in most', () => {
    const flights = systems
      .slice(1)
      .flatMap((s, i) => [1, 2].map((k) => fly(s, casual(makeRng(10 * i + k)), 0.9)));
    const hurt = flights.filter((f) => f.hits.length > 0).length / flights.length;
    expect(hurt).toBeGreaterThan(0.15);
    expect(hurt).toBeLessThan(0.55);
  }, 60_000);
});
