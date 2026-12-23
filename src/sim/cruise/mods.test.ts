import { describe, expect, it } from 'vitest';
import { DEFAULT_BALANCE as balance } from '@/contracts/balance';
import type { CruiseInput, CruiseState, LegSpec } from '@/contracts/cruise';
import type { Resources } from '@/contracts/run';
import { DT, SHIP_RADIUS_CU } from '@/contracts/units';
import type { Mods } from '../mods';
import { cruiseSim, fxHazards, fxStraight } from './index';

const { clone, copyInto, create, hash, step } = cruiseSim;
const COAST: CruiseInput = { yaw: 0, pitch: 0, boost: false };
const DODGE: CruiseInput = { yaw: 1, pitch: 0, boost: false, dodge: true };
const { dodgeCooldown, dodgeSeconds, dodgeRamSeconds } = balance.cruise;

function launch(leg: LegSpec, mods?: Mods, res: Partial<Resources> = {}): CruiseState {
  const stats = mods ? { ...balance.ship, mods } : balance.ship;
  const start = { bearing: 0, w: 1, targetNode: leg.destinations[0]!.nodeId };
  return create(leg, start, stats, { ...balance.run.start, ...res }, balance);
}

const wait = (s: CruiseState, seconds: number): void => {
  for (let i = 0; i < Math.round(seconds / DT); i++) step(s, COAST);
};
/** Presses dodge for one tick and says whether a dash started. */
function dodge(s: CruiseState): boolean {
  step(s, DODGE);
  const started = s.events.some((e) => e.type === 'dodge');
  step(s, COAST);
  return started;
}

describe('without play-changing perks', () => {
  it('flies exactly as before: empty or zero mods keep the replay hash', () => {
    const runs = [undefined, {}, { tail: 0, dodge2: 0, wreck: 0 }].map((m) => launch(fxHazards, m));
    for (let i = 0; i < 3000; i++) {
      const input = { yaw: i % 700 < 60 ? 0.5 : 0, pitch: 0, boost: false, dodge: i % 400 === 0 };
      for (const s of runs) step(s, input);
    }
    expect(hash(runs[1]!)).toBe(hash(runs[0]!));
    expect(hash(runs[2]!)).toBe(hash(runs[0]!));
  });
});

describe('Double Dodge', () => {
  const twice = { dodge2: 1 };

  it('dodges twice, then waits for the cooldown, then twice again', () => {
    const s = launch(fxStraight, twice);
    expect(dodge(s)).toBe(true);
    expect(s.dodgeCooldown).toBe(0);
    wait(s, dodgeSeconds);
    expect(dodge(s)).toBe(true);
    expect(s.dodgeCooldown).toBeGreaterThan(0);
    wait(s, dodgeSeconds);
    expect(dodge(s)).toBe(false);
    wait(s, dodgeCooldown);
    expect([dodge(s), dodge(s), dodge(s)]).toEqual([true, true, false]);
  });

  it('gives the spare one back after a cooldown, also when it was used alone', () => {
    const s = launch(fxStraight, twice);
    dodge(s);
    wait(s, dodgeCooldown);
    expect([dodge(s), dodge(s), dodge(s)]).toEqual([true, true, false]);
  });

  it('allows one dodge without the perk', () => {
    const s = launch(fxStraight);
    expect([dodge(s), dodge(s)]).toEqual([true, false]);
  });

  it('is part of the hash, the clone and the copy', () => {
    const s = launch(fxStraight, twice);
    const fresh = hash(s);
    (s as CruiseState & { _spareDodges: number })._spareDodges = 0;
    expect(hash(s)).not.toBe(fresh);
    expect(hash(clone(s))).toBe(hash(s));
    const other = launch(fxStraight, twice);
    copyInto(other, s);
    expect(hash(other)).toBe(hash(s));
  });
});

describe('Wrecking Ball', () => {
  const rocks = [300, 420, 540].map(
    (z) => ({ kind: 'debris', x: 0, y: 0, z, radius: 25, damage: 1 }) as const,
  );
  const field: LegSpec = { ...fxStraight, hazards: rocks, pickups: [] };

  /** Rams every rock and returns the speed gained and the charges found. */
  function smashAll(mods?: Mods, boost = 0): { gained: number; boost: number; ship: CruiseState } {
    const s = launch(field, mods, { boost });
    const w = s.w;
    for (const rock of rocks) {
      s.x = 0;
      s.y = 0;
      s.z = rock.z - rock.radius - SHIP_RADIUS_CU;
      s.ramTimer = dodgeRamSeconds;
      while (s.z < rock.z) step(s, COAST);
    }
    expect(s.demolished).toBe(3);
    return { gained: s.w - w, boost: s.res.boost, ship: s };
  }

  it('turns smashed rocks into speed, and every third into a boost charge', () => {
    const { gained, boost, ship } = smashAll({ wreck: 0.03 });
    expect(gained).toBeCloseTo(0.09, 9);
    expect(boost).toBe(1);
    expect(ship.collected.boost).toBe(1);
    expect(ship.damageTaken).toBe(0);
  });

  it('does nothing for others, and never overfills the boost rack', () => {
    const plain = smashAll();
    expect(plain.gained).toBeCloseTo(0, 9);
    expect(plain.boost).toBe(0);
    expect(smashAll({ wreck: 0.03 }, balance.ship.maxBoost).boost).toBe(balance.ship.maxBoost);
  });
});

describe('Comet Tail', () => {
  const base = balance.ship.pickupRadius * balance.cruise.pickupRadiusScale;
  const beside = (x: number): LegSpec => ({
    ...fxStraight,
    hazards: [],
    pickups: [{ id: 0, kind: 'scrap', amount: 5, x, y: 0, z: 1500 }],
  });
  function collects(x: number, mods: Mods | undefined, inFlow: boolean): boolean {
    const s = launch(beside(x), mods);
    s.x = 0;
    s.z = 1400;
    s.flowActive = inFlow;
    while (s.z < 1600) {
      if (!inFlow) s.flowTimer = 0;
      step(s, COAST);
    }
    return s.pickupCount === 1;
  }

  it('reaches four pickup radii in flow, and only in flow', () => {
    const tail = { tail: 4 };
    expect(collects(base * 3.9, tail, true)).toBe(true);
    expect(collects(base * 4 + SHIP_RADIUS_CU + 1, tail, true)).toBe(false);
    expect(collects(base * 3.9, tail, false)).toBe(false);
    expect(collects(base * 3.9, undefined, true)).toBe(false);
  });
});
