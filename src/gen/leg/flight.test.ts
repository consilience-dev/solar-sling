import { describe, expect, it } from 'vitest';
import type { CruiseInput, LegSpec } from '@/contracts/cruise';
import { DT } from '@/contracts/units';
import { cruise } from '@/sim';
import { distance } from './lines';
import { fly } from './pilots';
import { balance, cases, clustersOf, gatesOn, nameOf, quantiles } from './testing';

/** A few thousand simulated flights take longer than the default limit on a busy machine. */
const SLOW = 60_000;

describe('flying the generated legs', () => {
  const routes = cases.flatMap((c) => c.edges.map((edge) => ({ ...c, edge })));

  it('brings a pilot who never steers to the right place unharmed and empty-handed', {
    timeout: SLOW,
  }, () => {
    for (const c of routes) {
      const { end } = fly(c.leg, c.edge.to, c.edge.bearing, c.w, balance);
      expect(end.outcome, nameOf(c)).toBe('arrived');
      expect(end.arrivedNode, nameOf(c)).toBe(c.edge.to);
      expect(end.towed, nameOf(c)).toBe(false);
      expect(end.damageTaken, nameOf(c)).toBe(0);
      expect(end.pickupCount, nameOf(c)).toBe(0);
    }
  });

  it('lets the autopilot reach every destination from bearing 0', { timeout: SLOW }, () => {
    const quality: number[] = [];
    for (const c of routes) {
      const { end } = fly(c.leg, c.edge.to, 0, c.w, balance, cruise.createAutopilot());
      expect(end.arrivedNode, nameOf(c)).toBe(c.edge.to);
      expect(end.entryQuality, nameOf(c)).toBeGreaterThanOrEqual(0.8);
      quality.push(end.entryQuality);
    }
    console.log(`autopilot entry quality: ${quantiles(quality)}`);
  });

  /** A ship flying straight ahead from some point of the leg. */
  const startAt = (leg: LegSpec, x: number, y: number, z: number, w: number) => {
    const { nodeId: targetNode } = leg.destinations[0]!;
    const start = { bearing: 0, w, targetNode };
    const s = cruise.create(leg, start, balance.ship, { ...balance.run.start }, balance);
    Object.assign(s, { x, y, z });
    return s;
  };
  const idle: CruiseInput = { yaw: 0, pitch: 0, boost: false, dodge: false };

  it('lets a pilot smash a whole debris cluster by chaining dodges', { timeout: SLOW }, () => {
    const { dodgeDistance, dodgeSeconds } = balance.cruise;
    let flown = 0;
    for (const c of cases) {
      for (const group of clustersOf(c.leg)) {
        const [a, b] = [group[0]!, group[1]!];
        // Come in from the side opposite to the second piece, with nothing else around.
        const leg = { ...c.leg, hazards: group };
        const s = startAt(leg, a.x - (b.x - a.x), a.y - (b.y - a.y), a.z - 80, c.w);
        for (const piece of group) {
          const speedPerDash = () => {
            const z = s.z;
            const probe = cruise.clone(s);
            cruise.step(probe, idle);
            return ((probe.z - z) / DT) * dodgeSeconds;
          };
          while (piece.z - s.z > speedPerDash()) cruise.step(s, idle);
          const dx = (piece.x - s.x) / dodgeDistance;
          const dy = (piece.y - s.y) / dodgeDistance;
          cruise.step(s, { yaw: dx, pitch: dy, boost: false, dodge: true });
          while (s.dodgeTimer > 0) cruise.step(s, idle);
        }
        expect(s.demolished, nameOf(c)).toBe(group.length);
        expect(s.damageTaken, nameOf(c)).toBe(0);
        flown += 1;
      }
    }
    expect(flown).toBeGreaterThan(100);
  });

  it('rewards the dodge around a gate', { timeout: SLOW }, () => {
    for (const c of cases) {
      c.leg.destinations.forEach((d, i) => {
        for (const gate of gatesOn(c.leg, i)) {
          const behind = c.leg.pickups
            .filter((p) => p.kind !== 'fuel' && p.z > gate.z)
            .sort((p, q) => distance(p, gate) - distance(q, gate))[0]!;
          const slope = { x: d.x / c.leg.length, y: d.y / c.leg.length };
          const from = gate.z - 90;
          const s = startAt(c.leg, slope.x * from, slope.y * from, from, c.w);
          const inverse = 1 / Math.sqrt(slope.x ** 2 + slope.y ** 2 + 1);
          Object.assign(s, { nx: slope.x * inverse, ny: slope.y * inverse, nz: inverse });
          const dx = behind.x - gate.x - slope.x * (behind.z - gate.z);
          const dy = behind.y - gate.y - slope.y * (behind.z - gate.z);
          const push = 1 / Math.sqrt(dx * dx + dy * dy);
          cruise.step(s, { yaw: dx * push, pitch: dy * push, boost: false, dodge: true });
          while (s.z < behind.z + 10) cruise.step(s, idle);
          expect(s.damageTaken, nameOf(c)).toBe(0);
          expect(s.pickupTaken[behind.id], nameOf(c)).toBe(1);
        }
      });
    }
  });
});
