import { describe, expect, it } from 'vitest';
import { DEFAULT_BALANCE } from '@/contracts/balance';
import type { CruiseInput, CruiseState, LegSpec } from '@/contracts/cruise';
import { create, createAutopilot, fxCore, fxFork, fxStraight, RingState, step } from './index';

const balance = DEFAULT_BALANCE;

/** `burned` is the fuel spent on steering, before what pickups and rings gave back. */
function pilot(leg: LegSpec, targetNode: number, w: number): { s: CruiseState; burned: number } {
  const s = create(leg, { bearing: 0, w, targetNode }, balance.ship, balance.run.start, balance);
  let burned = 0;
  const input = { yaw: 0, pitch: 0, boost: false };
  const autopilot = createAutopilot();
  autopilot.reset(s);
  while (s.outcome === null) {
    autopilot.act(s, input);
    const { fuel } = s.res;
    step(s, input);
    // Nothing is collected or passed on this leg while the pilot steers hard, so a drop is all steering.
    burned += Math.max(0, fuel - s.res.fuel);
  }
  return { s, burned };
}

describe('autopilot', () => {
  const rows: string[] = [];
  for (const w of [0.5, 1.5, 3]) {
    it(`reaches every fxFork destination at w = ${w}`, () => {
      for (const { nodeId } of fxFork.destinations) {
        const { s, burned } = pilot(fxFork, nodeId, w);
        expect(s.outcome).toBe('arrived');
        expect(s.arrivedNode).toBe(nodeId);
        expect(s.towed).toBe(false);
        expect(s.entryQuality).toBeGreaterThanOrEqual(0.8);
        expect(s.damageTaken).toBe(0);
        rows.push(
          `w ${w}  node ${nodeId}  burned ${burned.toFixed(1)}  end ${s.res.fuel.toFixed(1)}  quality ${s.entryQuality}` +
            `  clean ${s.cleanRings}  flow ${s.bestFlow.toFixed(0)} s` +
            `  miss ${s.missDistance.toFixed(0)} cu  ${s.t.toFixed(1)} s`,
        );
      }
      if (w === 3) console.log(`autopilot fuel on fxFork from bearing 0\n${rows.join('\n')}`);
    });
  }

  it('crosses the debris of fxCore', () => {
    for (const { nodeId } of fxCore.destinations) {
      const { s } = pilot(fxCore, nodeId, 2.8);
      expect(s.arrivedNode).toBe(nodeId);
      expect(s.damageTaken).toBe(0);
    }
  });

  it('dodges through a ring that steering can no longer reach', () => {
    const { ringRadius } = fxStraight;
    const { dodgeDistance } = balance.cruise;
    const fly = (outside: number, canDodge: boolean) => {
      const rings = [ringRadius + outside, 0, 120];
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

  it('rejects a target that is not on the leg', () => {
    expect(() => pilot(fxFork, 99, 1)).toThrow(/99/);
  });
});
