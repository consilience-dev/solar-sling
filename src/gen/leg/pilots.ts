/** Helpers that fly generated legs. Only tests and evidence scripts import this file. */
import type { CruisePolicy } from '@/contracts/bots';
import type { CruiseHazard, CruiseInput, CruiseState, LegSpec } from '@/contracts/cruise';
import { cruise } from '@/sim';
import { pacedSpeedAt, positionAt, speedAt } from './drift';
import { distance } from './lines';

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

/**
 * The autopilot with the eyes and hands of an ordinary player: it notices rocks only `sight` seconds ahead and its
 * hands follow `delay` seconds late, both on the player's clock.
 */
export function createLatePilot(sight: number, delay: number): CruisePolicy {
  const pilot = cruise.createAutopilot();
  let view: CruiseState | null = null;
  let hazards: CruiseHazard[] = [];
  let orders: Array<CruiseInput & { at: number }> = [];
  return {
    reset(s) {
      hazards = [...s.leg.hazards];
      view = Object.create(s, { leg: { value: { ...s.leg, hazards } } }) as CruiseState;
      orders = [];
      pilot.reset(view);
    },
    act(s, out) {
      const paced = pacedSpeedAt(s.w, s.balance);
      s.leg.hazards.forEach((h, i) => {
        const isSeen = distance(positionAt(h, s.t), s) - h.radius < sight * paced;
        // Every hazard keeps its place in the list, so an unseen one is put far behind the ship.
        hazards[i] = isSeen || h.kind !== 'debris' ? h : { ...h, z: -s.leg.length };
      });
      pilot.act(view!, out);
      orders.push({ ...out, at: s.t + (delay * paced) / speedAt(s.w, s.balance) });
      Object.assign(out, { yaw: 0, pitch: 0, boost: false, dodge: false });
      while (orders.length > 0 && orders[0]!.at <= s.t) {
        const { yaw, pitch, dodge } = orders.shift()!;
        Object.assign(out, { yaw, pitch, dodge: out.dodge || dodge });
      }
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
