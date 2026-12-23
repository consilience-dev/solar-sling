import { describe, expect, it } from 'vitest';
import { DEFAULT_BALANCE } from '@/contracts/balance';
import type { CruiseInput, CruiseState, LegSpec } from '@/contracts/cruise';
import type { Vec3 } from '@/contracts/math';
import type { AutopilotOptions } from './autopilot';
import { FIELD_RULES, type FieldRules, randomField, withPrize } from './fields';
import { create, createAutopilot, fxCore, fxFork, fxStraight, RingState, step } from './index';
import { distanceToLane } from './lane';
import type { Hazard, Leg } from './leg';

const balance = DEFAULT_BALANCE;

const START = balance.run.start;

/** Flies a leg to its end. With `seen`, the pilot is shown that leg instead of the real one. */
function pilot(
  leg: LegSpec,
  targetNode: number,
  w: number,
  seen = leg,
  options: AutopilotOptions = {},
): CruiseState {
  const s = create(leg, { bearing: 0, w, targetNode }, balance.ship, START, balance);
  const input = { yaw: 0, pitch: 0, boost: false };
  const autopilot = createAutopilot(options);
  autopilot.reset(s);
  while (s.outcome === null) {
    autopilot.act(seen === leg ? s : { ...s, leg: seen }, input);
    step(s, input);
  }
  return s;
}

/** The destination whose route passes closest to a point. */
function nearestTo({ x, y, z }: Vec3, { destinations, length }: LegSpec): number {
  const f = z / length;
  const off = destinations.map(
    (d) => (d.x * f - x) * (d.x * f - x) + (d.y * f - y) * (d.y * f - y),
  );
  return destinations[off.indexOf(Math.min(...off))]!.nodeId;
}

describe('autopilot', () => {
  const rows: string[] = [];
  for (const w of [0.5, 1.5, 3]) {
    it(`reaches every fxFork destination at w = ${w}`, () => {
      for (const { nodeId } of fxFork.destinations) {
        const s = pilot(fxFork, nodeId, w);
        expect(s.outcome).toBe('arrived');
        expect(s.arrivedNode).toBe(nodeId);
        expect(s.towed).toBe(false);
        expect(s.entryQuality).toBeGreaterThanOrEqual(0.8);
        expect(s.damageTaken).toBe(0);
        rows.push(
          `w ${w}  node ${nodeId}  fuel ${s.res.fuel.toFixed(0)}  quality ${s.entryQuality}` +
            `  clean ${s.cleanRings}  flow ${s.bestFlow.toFixed(0)} s` +
            `  miss ${s.missDistance.toFixed(0)} cu  ${s.t.toFixed(1)} s`,
        );
      }
      if (w === 3) console.log(`autopilot on fxFork from bearing 0\n${rows.join('\n')}`);
    });
  }

  it('crosses the debris of fxCore', () => {
    for (const { nodeId } of fxCore.destinations) {
      const s = pilot(fxCore, nodeId, 2.8);
      expect(s.arrivedNode).toBe(nodeId);
      expect(s.damageTaken).toBe(0);
    }
  });

  it('dodges through a ring that steering can no longer reach', () => {
    const { ringRadius } = fxStraight;
    const { dodgeDistance } = balance.cruise;
    const fly = (outside: number, canDodge: boolean) => {
      const rings = [ringRadius + outside, 0, 70];
      const destinations = [{ ...fxStraight.destinations[0]!, rings }];
      const leg = { ...fxStraight, destinations };
      const s = create(
        leg,
        { bearing: 0, w: 1, targetNode: destinations[0]!.nodeId },
        balance.ship,
        balance.run.start,
        balance,
      );
      if (!canDodge) s.dodgeCooldown = 10;
      const autopilot = createAutopilot();
      const input: CruiseInput = { yaw: 0, pitch: 0, boost: false };
      let dodges = 0;
      while (s.ringState[0] === RingState.Pending) {
        autopilot.act(s, input);
        step(s, input);
        dodges += s.events.filter((e) => e.type === 'dodge').length;
      }
      return { ring: s.ringState[0], dodges };
    };
    for (const outside of [20, dodgeDistance - 5]) {
      expect(fly(outside, true)).toEqual({ ring: RingState.Passed, dodges: 1 });
      expect(fly(outside, false)).toEqual({ ring: RingState.Missed, dodges: 0 });
    }
    expect(fly(dodgeDistance + 60, true)).toEqual({ ring: RingState.Missed, dodges: 0 });
  });

  describe('as the fairness test, on random fields', () => {
    const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);
    const targetOf = (seed: number) => 1 + (seed % 3);

    const DENSE: FieldRules = { ...FIELD_RULES, rocksPerField: [14, 20] };

    it.each([
      ['at low speed', FIELD_RULES, 0.6],
      ['at medium speed', FIELD_RULES, 1.5],
      ['at high speed', FIELD_RULES, 3],
      ['with twice the rocks', DENSE, 1.5],
    ])('crosses every one unharmed and on target %s', { timeout: 30_000 }, (_, rules, w) => {
      let quality = 0;
      for (const seed of SEEDS) {
        const s = pilot(randomField(seed, rules), targetOf(seed), w);
        expect(s, `seed ${seed}`).toMatchObject({
          outcome: 'arrived',
          towed: false,
          damageTaken: 0,
          arrivedNode: targetOf(seed),
        });
        quality += s.entryQuality;
      }
      expect(quality / SEEDS.length).toBeGreaterThan(0.9);
    });

    it('can win most prizes beside the gaps unharmed, and never by accident', () => {
      let taken = 0;
      for (const seed of SEEDS) {
        const leg = withPrize(randomField(seed));
        const target = nearestTo(leg.pickups[0]!, leg);
        expect(pilot(leg, target, 1.5).collected.exotic).toBe(0);
        const s = pilot(leg, target, 1.5, leg, { takesPrizes: true });
        expect(s, `seed ${seed}`).toMatchObject({ damageTaken: 0, towed: false });
        taken += s.collected.exotic;
      }
      expect(taken / SEEDS.length).toBeGreaterThan(0.85);
      // Takes about 3 s here and twice that on a busy CI machine.
    }, 30_000);

    it('which a pilot blind to hazards does not', () => {
      let hurt = 0;
      for (const seed of SEEDS) {
        const leg = randomField(seed);
        const seen = { ...leg, hazards: [], landmarks: [] };
        const s = pilot(leg, targetOf(seed), 1.5, seen);
        if (s.damageTaken > 0) hurt += 1;
      }
      expect(hurt).toBeGreaterThan(SEEDS.length * 0.4);
    });
  });

  it('takes the gap of a landmark in its way', () => {
    const gap = { ax: 200, ay: 100, az: 2500, bx: 260, by: 60, bz: 3500, radius: 90 };
    const place = { kind: 'asteroids', x: 0, y: 0, z: 3000, radius: 500, gap } as const;
    const leg: Leg = { ...fxStraight, landmarks: [place] };
    const s = create(leg, { bearing: 0, w: 1, targetNode: 1 }, balance.ship, START, balance);
    const autopilot = createAutopilot();
    const input: CruiseInput = { yaw: 0, pitch: 0, boost: false };
    while (s.outcome === null) {
      autopilot.act(s, input);
      step(s, input);
      if (s.z > gap.az && s.z < gap.bz) {
        expect(distanceToLane(gap, s.x, s.y, s.z)).toBeLessThan(gap.radius);
      }
    }
    expect(s.towed).toBe(false);
  });

  it('dodges when it is too late to turn', () => {
    const rock: Hazard = { kind: 'debris', x: 5, y: 0, z: 110, radius: 40, damage: 1 };
    const cross = (canDodge: boolean) => {
      const leg: Leg = { ...fxStraight, hazards: [rock] };
      const s = create(leg, { bearing: 0, w: 1, targetNode: 1 }, balance.ship, START, balance);
      if (!canDodge) s.dodgeCooldown = 10;
      const autopilot = createAutopilot();
      const input: CruiseInput = { yaw: 0, pitch: 0, boost: false };
      let dodges = 0;
      while (s.z < 300) {
        autopilot.act(s, input);
        step(s, input);
        dodges += s.events.filter((e) => e.type === 'dodge').length;
      }
      return { dodges, damage: s.damageTaken };
    };
    expect(cross(true)).toEqual({ dodges: 1, damage: 0 });
    expect(cross(false)).toEqual({ dodges: 0, damage: 1 });
  });

  it('rejects a target that is not on the leg', () => {
    expect(() => pilot(fxFork, 99, 1)).toThrow(/99/);
  });
});
