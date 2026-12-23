import { describe, expect, it } from 'vitest';
import { hypot, PI } from '@/core';
import { transitSim } from '@/sim/transit';
import { chainGain } from './chains';
import { closestApproach } from './checks';
import { radialExtent } from './rails';
import { TABLES } from './tables';
import { coast, HOLD, launch, samples } from './testing-g5';

const all = samples('blackHole', 60);
const holeOf = (s: (typeof all)[number]) => s.spec.bodies[0]!;

describe('blackHole', () => {
  it('builds the hole to the table: horizon, ring, inward spiral, spin and disc', () => {
    for (const s of all) {
      const hole = holeOf(s);
      const h = hole.radius;
      expect(hole.collide).toBe('horizon');
      expect(h).toBeGreaterThanOrEqual(4);
      expect(h).toBeLessThanOrEqual(10);
      expect(hole.anchor!.ringRadius).toBeCloseTo(9 * h, 9);
      expect(hole.anchor!.minRadius).toBeCloseTo(1.6 * h, 9);
      expect(hole.decay!.iscoRadius).toBeCloseTo(3 * h, 9);
      expect(hole.spin!.zoneRadius).toBeCloseTo(4.5 * h, 9);
      if (hole.visual.type !== 'blackHole') throw new Error('wrong visual');
      expect(hole.visual.disk!.inner).toBeCloseTo(3 * h, 9);
      expect(hole.visual.disk!.outer / h).toBeGreaterThanOrEqual(5.6);
      expect(hole.visual.disk!.outer / h).toBeLessThanOrEqual(6.7);
      expect(hole.heat!.radius).toBe(hole.visual.disk!.outer);
      for (const b of s.spec.bodies) if (b.orbit) expect(b.orbit.dir).toBe(hole.spin!.sense);
    }
  });

  it('bends a par-speed path that passes at five horizon radii by 20 to 40 degrees', () => {
    for (const s of all) {
      const { spec, w } = s;
      const hole = { ...holeOf(s), orbit: null };
      const alone = { ...spec, bodies: [hole], pickups: [] };
      let degrees = 0;
      // Aim so that the closest approach, after the bending, is at five horizon radii.
      let miss = 5 * hole.radius;
      let closest = 0;
      for (let i = 0; i < 6; i++) {
        const probe = launch(alone, 1, w);
        probe.x = miss;
        probe.y *= 0.95;
        closest = Number.POSITIVE_INFINITY;
        while (!probe.outcome) {
          transitSim.step(probe, { anchor: false, steer: 0, boost: false });
          closest = Math.min(closest, hypot(probe.x, probe.y));
        }
        degrees = (Math.abs(probe.bearing) * 180) / PI;
        miss += 5 * hole.radius - closest;
      }
      expect(degrees, `seed ${s.seed}`).toBeGreaterThan(20);
      expect(degrees, `seed ${s.seed}`).toBeLessThan(40);
    }
  });

  it('pulls only inside the outer lanes', () => {
    for (const { spec } of all) {
      const [well] = spec.fields;
      if (well?.kind !== 'gravity') throw new Error('no gravity well');
      const wobble = spec.bodies[0]!.orbit?.a ?? 0;
      expect(well.maxRadius + wobble).toBeLessThan(spec.entryLanes[2]!.offset);
    }
  });

  it('has a companion star in about half the systems, which makes the hole move a little', () => {
    const paired = all.filter(({ spec }) => spec.bodies.some((b) => b.kind === 'star'));
    expect(paired.length).toBeGreaterThan(all.length * 0.3);
    expect(paired.length).toBeLessThan(all.length * 0.7);
    for (const { spec } of paired) {
      const star = spec.bodies.find((b) => b.kind === 'star')!;
      expect(spec.bodies[0]!.orbit!.a).toBeLessThan(star.orbit!.a / 5);
      expect(spec.bodies[0]!.orbit!.period).toBeCloseTo(star.orbit!.period, 9);
    }
  });

  it('is a chain of 9 to 14 bodies that offers more gain than an ordinary system', () => {
    for (const { spec, p, seed } of all) {
      const chain = spec.bodies.filter((b) => b.kind !== 'star' && b.kind !== 'blackHole');
      expect(
        chain.every((b) => b.anchor),
        `seed ${seed}`,
      ).toBe(true);
      expect(chain.length, `seed ${seed}`).toBeGreaterThanOrEqual(9);
      expect(chain.length, `seed ${seed}`).toBeLessThanOrEqual(14);
      const worth = p.dwPar * p.node.boostFactor;
      const moving = spec.bodies.filter((b) => b.orbit);
      expect(chainGain(moving) / worth, `seed ${seed}`).toBeCloseTo(3, 1);
      for (const b of moving)
        expect(chainGain([b])).toBeLessThanOrEqual(TABLES.chain.most * worth + 1e-9);
    }
  });

  it('offers a ring within 100 su of the start of every lane', () => {
    for (const { spec, w, seed } of all) {
      for (const lane of [0, 1, 2]) {
        const s = launch(spec, lane, w);
        const start = { x: s.x, y: s.y };
        while (!s.outcome && s.tethers === 0) transitSim.step(s, HOLD);
        expect(s.tethers, `seed ${seed} lane ${lane}`).toBe(1);
        expect(hypot(s.x - start.x, s.y - start.y)).toBeLessThan(110);
      }
    }
  });

  it('leads the inner chain to the middle, where the hole is the last peg', () => {
    for (const { spec, seed } of all) {
      const hub = spec.bodies.filter((b) => b.kind === 'star' || b.kind === 'blackHole');
      const edge = Math.max(
        ...hub.map((b) => radialExtent(spec.bodies, b.id).hi + b.anchor!.ringRadius),
      );
      const lowest = Math.min(
        ...spec.bodies
          .filter((b) => !hub.includes(b))
          .map((b) => b.orbit!.a - b.anchor!.ringRadius),
      );
      expect(lowest, `seed ${seed}`).toBeGreaterThan(edge);
      // No longer than the longest link of a chain.
      expect(lowest - edge, `seed ${seed}`).toBeLessThan(140);
    }
  });

  it('keeps exotic matter inside the spiral and healing pods in risky places', () => {
    for (const { spec } of all) {
      const h = spec.bodies[0]!.radius;
      const exotic = spec.pickups.filter((k) => k.kind === 'exotic');
      expect(exotic.length).toBeGreaterThan(0);
      for (const k of exotic) {
        expect(k.body).toBe(0);
        expect(k.r).toBeLessThan(3 * h);
        expect(k.r).toBeGreaterThan(1.6 * h);
      }
      for (const k of spec.pickups.filter((x) => x.kind === 'snacks')) {
        // In the hot disc, or on the circle nearest to a body.
        const host = spec.bodies[k.body]!;
        const nearest = Math.min(...spec.pickups.filter((x) => x.body === k.body).map((x) => x.r));
        if (k.body === 0) expect(k.r).toBeLessThan(host.heat!.radius);
        else expect(k.r).toBe(nearest);
      }
    }
  });

  it('never puts the horizon inside another anchor ring', () => {
    for (const { spec } of all) {
      for (const b of spec.bodies.slice(1)) {
        const gap = closestApproach(spec, 0, b.id) - spec.bodies[0]!.radius;
        expect(gap).toBeGreaterThan(b.anchor!.ringRadius);
      }
    }
  });

  it('rewards holding on close in, and ends the run of a ship that never lets go', () => {
    for (const s of all.slice(0, 12)) {
      const hole = { ...holeOf(s), orbit: null };
      const ship = launch({ ...s.spec, bodies: [hole], fields: [], pickups: [] }, 1, s.w);
      ship.x = hole.spin!.sense * 2.4 * hole.radius;
      ship.y = 0;
      while (ship.tSweep < PI / 2) transitSim.step(ship, HOLD);
      expect(ship.w - s.w).toBeGreaterThan(0.1 * s.spec.dwPar);
      const safe = transitSim.clone(ship);
      expect(coast(safe).outcome).toBe('exited');
      for (let i = 0; i < 1000 && !ship.outcome; i++) transitSim.step(ship, HOLD);
      expect(ship.outcome).toBe('swallowed');
    }
  });
});
