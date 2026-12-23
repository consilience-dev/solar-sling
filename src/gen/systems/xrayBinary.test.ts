import { describe, expect, it } from 'vitest';
import { cos, sin, sinh } from '@/core';
import { transitSim } from '@/sim/transit';
import { chainGain } from './chains';
import { orbitBeta } from './rails';
import { TABLES } from './tables';
import { coast, HOLD, hazardsOf, launch, samples } from './testing-g5';

const all = samples('xrayBinary', 60);

describe('xrayBinary', () => {
  it('is a compact object and a donor star facing each other on one shared orbit', () => {
    let holes = 0;
    for (const { spec } of all) {
      const [compact, donor] = spec.bodies;
      if (compact!.kind === 'blackHole') holes++;
      else expect(compact!.kind).toBe('neutronStar');
      expect(donor!.kind).toBe('star');
      const separation = compact!.orbit!.a + donor!.orbit!.a;
      expect(separation).toBeGreaterThanOrEqual(110);
      expect(separation).toBeLessThanOrEqual(170);
      expect(compact!.orbit!.period).toBeCloseTo(donor!.orbit!.period, 9);
      const apart = compact!.orbit!.meanAnomaly0 - donor!.orbit!.meanAnomaly0;
      expect(Math.abs(cos(apart) + 1)).toBeLessThan(1e-9);
      expect(orbitBeta(compact!.orbit!)).toBeLessThanOrEqual(0.4 + 1e-9);
      expect(orbitBeta(compact!.orbit!)).toBeGreaterThan(orbitBeta(donor!.orbit!));
      // Gains stack: the spin goes with the orbit.
      expect(compact!.spin!.sense).toBe(compact!.orbit!.dir);
      expect(separation).toBeGreaterThan(compact!.anchor!.ringRadius + donor!.heat!.radius);
      expect(separation).toBeGreaterThan(compact!.radius + donor!.anchor!.ringRadius);
    }
    expect(holes / all.length).toBeGreaterThan(0.5);
    expect(holes / all.length).toBeLessThan(0.9);
  });

  it('streams fuel off the outer part of the donor heat zone', () => {
    for (const { spec } of all) {
      const donor = spec.bodies[1]!;
      expect(donor.scoop!.resource).toBe('fuel');
      expect(donor.scoop!.outer).toBe(donor.heat!.radius);
      expect(donor.scoop!.inner).toBeGreaterThan((donor.radius + donor.heat!.radius) / 2 - 1e-9);
    }
  });

  it('fires two opposite jets that stay off the outer lanes', () => {
    for (const { spec } of all) {
      const jets = hazardsOf(spec, 'jet');
      expect(jets).toHaveLength(2);
      expect(cos(jets[1]!.angle - jets[0]!.angle)).toBeCloseTo(-1, 9);
      const reach = spec.bodies[0]!.orbit!.a;
      for (const j of jets) {
        for (const edge of [-j.halfWidth, 0, j.halfWidth]) {
          // Wherever the compact object is on its orbit.
          const x = reach + j.length * Math.abs(cos(j.angle + edge));
          expect(x).toBeLessThan(spec.entryLanes[2]!.offset);
        }
      }
    }
  });

  it('gives about 0.6 par gains and 80% heat for a full ride of a jet', () => {
    for (const { spec, w } of all) {
      const [jet] = hazardsOf(spec, 'jet');
      // The jet on its own, standing still.
      const source = { ...spec.bodies[0]!, orbit: null, heat: null };
      const s = launch({ ...spec, bodies: [source], hazards: [jet!], pickups: [] }, 1, w);
      s.x = jet!.innerRadius * cos(jet!.angle);
      s.y = jet!.innerRadius * sin(jet!.angle);
      // Proper velocity along the jet.
      Object.assign(s, { px: sinh(w) * cos(jet!.angle), py: sinh(w) * sin(jet!.angle) });
      let hottest = 0;
      while (!s.outcome) {
        transitSim.step(s, { anchor: false, steer: 0, boost: false });
        hottest = Math.max(hottest, s.heat);
      }
      expect((s.w - w) / spec.dwPar).toBeGreaterThan(0.5);
      expect((s.w - w) / spec.dwPar).toBeLessThan(0.65);
      expect(hottest).toBeGreaterThan(0.65);
      expect(hottest).toBeLessThan(0.85);
      expect(s.damageTaken).toBe(0);
    }
  });

  it('keeps exotic matter behind the compact object, on the side away from the donor', () => {
    for (const { spec } of all) {
      const k = spec.pickups.findIndex((x) => x.kind === 'exotic');
      const at = new Float64Array(2);
      for (const t of [0, 9, 31]) {
        transitSim.pickupPos(spec, k, t, at);
        const b = transitSim.bodyState(spec, 0, t, { x: 0, y: 0, vx: 0, vy: 0, radius: 0 });
        expect(Math.hypot(at[0]! - b.x, at[1]! - b.y)).toBeCloseTo(14, 6);
        expect(Math.hypot(at[0]!, at[1]!)).toBeGreaterThan(Math.hypot(b.x, b.y));
      }
    }
  });

  it('surrounds the pair with 9 to 14 chain bodies that never enter its reach', () => {
    for (const { spec } of all) {
      const [compact, donor, ...chain] = spec.bodies;
      expect(chain.length).toBeGreaterThanOrEqual(9);
      expect(chain.length).toBeLessThanOrEqual(14);
      const reach = Math.max(
        compact!.orbit!.a + compact!.anchor!.ringRadius,
        donor!.orbit!.a + Math.max(donor!.anchor!.ringRadius, donor!.heat!.radius),
      );
      for (const b of chain) expect(b.orbit!.a - b.anchor!.ringRadius).toBeGreaterThan(reach);
    }
  });

  it('offers the full gain of a chain system in all, the pair included', () => {
    for (const { spec, p } of all) {
      expect(chainGain(spec.bodies) / (spec.dwPar * p.node.boostFactor)).toBeCloseTo(
        TABLES.chain.gain,
        1,
      );
    }
  });

  it('lets the jets cut through the orbits of the inner chain', () => {
    const crossed = all.filter(({ spec }) => {
      const [jet] = hazardsOf(spec, 'jet');
      const lowest = Math.min(...spec.bodies.slice(2).map((b) => b.orbit!.a));
      return spec.bodies[0]!.orbit!.a + jet!.length > lowest;
    });
    expect(crossed.length).toBeGreaterThan(0.9 * all.length);
  });

  it('offers a first grab within 100 su of the start of every lane', () => {
    for (const { spec, w } of all) {
      for (const lane of [0, 1, 2]) {
        const s = launch(spec, lane, w);
        const [x, y] = [s.x, s.y];
        while (!s.outcome && s.tethers === 0) transitSim.step(s, HOLD);
        expect(Math.hypot(s.x - x, s.y - y)).toBeLessThan(100);
      }
    }
  });

  it('puts healing snacks only where it is risky: on arcs close to a body', () => {
    for (const { spec } of all) {
      const pods = spec.pickups.filter((k) => k.kind === 'snacks');
      expect(pods.length).toBeGreaterThan(0);
      for (const k of pods) {
        expect(k.body).toBeGreaterThanOrEqual(0);
        const { anchor, heat } = spec.bodies[k.body]!;
        // Close to the body, or inside its heat.
        expect(k.r).toBeLessThan(Math.max(0.7 * anchor!.ringRadius, heat?.radius ?? 0));
      }
    }
  });

  it('leaves the outer lanes cool', () => {
    for (const { spec, w } of all) expect(coast(launch(spec, 0, w)).heat).toBe(0);
  });
});
