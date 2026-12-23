import type { BalanceConfig, GalaxyMap, RunState, SystemSpec } from '@/contracts';
import { makeRng } from '@/core';
import { run as runLogic, transit } from '@/sim';

const TUNING = {
  /** Speed gained at home, as a share of what the system is built for: an ordinary first stage. */
  gain: 1,
};

/**
 * Takes a new run past its first system, shop and map, as if somebody had flown them well enough, and leaves
 * it ready for the first flight. For practising the flight on its own.
 */
export function skipToFirstFlight(
  run: RunState,
  map: GalaxyMap,
  home: SystemSpec,
  balance: BalanceConfig,
): void {
  const { transitSim } = transit;
  const lane = Math.max(
    0,
    home.entryLanes.findIndex((l) => l.label === 'centre'),
  );
  const entry = runLogic.beginTransit(run, home, lane, balance);
  const flown = transitSim.create(home, entry, run.stats, { ...run.res }, balance);
  flown.outcome = 'exited';
  flown.w = entry.w + home.dwPar * TUNING.gain;
  flown.exitBearing = 0;
  runLogic.applyTransitResult(run, map, home, transitSim.result(flown), 0, balance);
  // Nothing is bought, so it does not matter what is on offer.
  runLogic.makeOffer(run, home, makeRng(run.config.seed), balance);
  runLogic.acceptCard(run, null, balance);
  const routes = map.edges.filter((e) => e.from === run.nodeId);
  routes.sort((a, b) => Math.abs(a.bearing) - Math.abs(b.bearing));
  runLogic.chooseDestination(run, map, routes[0]!.to);
}
