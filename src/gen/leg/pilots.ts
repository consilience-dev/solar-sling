/** Helpers that fly generated legs. Only tests and evidence scripts import this file. */
import type { CruisePolicy } from '@/contracts/bots';
import type { CruiseInput, CruiseState, LegSpec } from '@/contracts/cruise';
import { cruise } from '@/sim';

/** The autopilot, but it does not see the rocks: it flies straight at the rings of its target. */
export function createBlindPilot(): CruisePolicy {
  const pilot = cruise.createAutopilot();
  // It reads everything but the leg from the ship itself.
  let view: CruiseState | null = null;
  return {
    reset(s) {
      const leg: LegSpec = { ...s.leg, hazards: [], landmarks: [] };
      view = Object.create(s, { leg: { value: leg } }) as CruiseState;
      pilot.reset(view);
    },
    act(_, out) {
      pilot.act(view!, out);
    },
  };
}

/** Flies a leg to its end. */
export function fly(
  leg: LegSpec,
  targetNode: number,
  bearing: number,
  w: number,
  balance: CruiseState['balance'],
  policy: CruisePolicy,
): CruiseState {
  const res = { ...balance.run.start };
  const s = cruise.create(leg, { bearing, w, targetNode }, balance.ship, res, balance);
  const input: CruiseInput = { yaw: 0, pitch: 0, boost: false, dodge: false };
  policy.reset(s);
  while (s.outcome === null) {
    policy.act(s, input);
    cruise.step(s, input);
  }
  return s;
}
