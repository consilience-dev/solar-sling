import { describe, expect, it } from 'vitest';
import { DEFAULT_BALANCE } from '@/contracts/balance';
import type { CruiseState, LegSpec } from '@/contracts/cruise';
import { create, createAutopilot, fxCore, fxFork, RingState, step } from './index';

const balance = DEFAULT_BALANCE;

function pilot(leg: LegSpec, targetNode: number, w: number): CruiseState {
  const s = create(leg, { bearing: 0, w, targetNode }, balance.ship, balance.run.start, balance);
  const input = { yaw: 0, pitch: 0, boost: false };
  const autopilot = createAutopilot();
  autopilot.reset(s);
  while (s.outcome === null) {
    autopilot.act(s, input);
    step(s, input);
  }
  return s;
}

/** Fuel burned by steering, leaving out what pickups and rings gave back. */
function fuelBurned(s: CruiseState): number {
  const refunds = s.ringState.filter((state) => state === RingState.Passed).length;
  return balance.run.start.fuel + s.collected.fuel + refunds - s.res.fuel;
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
          `w ${w}  node ${nodeId}  burned ${fuelBurned(s).toFixed(1)}  quality ${s.entryQuality}` +
            `  miss ${s.missDistance.toFixed(0)} cu  ${s.t.toFixed(1)} s`,
        );
      }
      if (w === 3) console.log(`autopilot fuel on fxFork from bearing 0\n${rows.join('\n')}`);
    });
  }

  it('crosses the debris of fxCore', () => {
    for (const { nodeId } of fxCore.destinations) {
      const s = pilot(fxCore, nodeId, 2.8);
      expect(s.arrivedNode).toBe(nodeId);
      expect(s.damageTaken).toBe(0);
    }
  });

  it('rejects a target that is not on the leg', () => {
    expect(() => pilot(fxFork, 99, 1)).toThrow(/99/);
  });
});
