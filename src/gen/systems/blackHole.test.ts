import { describe, expect, it } from 'vitest';
import { hypot, PI } from '@/core';
import { transitSim } from '@/sim/transit';
import { closestApproach } from './checks';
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
      expect(hole.visual.disk!.outer / h).toBeGreaterThanOrEqual(7);
      expect(hole.visual.disk!.outer / h).toBeLessThanOrEqual(9);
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
    for (const { spec } of all) {
      expect(spec.bodies.filter((b) => b.kind === 'planet').length).toBeLessThanOrEqual(2);
      expect(spec.bodies.length).toBeGreaterThan(1);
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
