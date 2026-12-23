import type { GalaxyMap, MapEdge, MapNode, RunState } from '@/contracts';

/** What the map screen works out from the run and the galaxy. Pure, so it can be tested without a page. */

const TUNING = {
  /** Rapidity difference that still counts as on par. */
  onPar: 0.06,
  /** Below this the heading needs no correction, radians. */
  straight: 0.02,
  scannerPerk: 'scanner',
};

export interface Route {
  node: MapNode;
  edge: MapEdge;
}

/** The choices open from where the ship is, west to east. */
export function routesFrom(map: GalaxyMap, run: RunState): Route[] {
  return map.edges
    .filter((e) => e.from === run.nodeId)
    .flatMap((edge) => {
      const node = map.nodes[edge.to];
      return node ? [{ node, edge }] : [];
    })
    .sort((a, b) => a.node.lateral - b.node.lateral);
}

/** Where the cursor starts: the lifeline if there is one, else the route with the least steering. */
export function suggestedRoute(routes: readonly Route[], exitBearing: number): Route | undefined {
  const turn = (r: Route) => Math.abs(r.edge.bearing - exitBearing);
  return routes.find((r) => r.node.lifeline) ?? [...routes].sort((a, b) => turn(a) - turn(b))[0];
}

/** 0 none, 1 bronze, 2 silver, 3 gold. The contract's `medal` and `stars` fields arrive with v7. */
export type Medal = 0 | 1 | 2 | 3;
export const MEDAL_TEXT = ['No medal', 'Bronze medal', 'Silver medal', 'Gold medal'] as const;
export function medalAt(run: RunState, nodeId: number): Medal {
  const visits = run.history.filter((h) => h.nodeId === nodeId);
  return (
    (visits.at(-1) as (RunState['history'][number] & { medal?: Medal }) | undefined)?.medal ?? 0
  );
}
export const starsOf = (run: RunState): number => (run as { stars?: number }).stars ?? 0;

/** Speed on offer as a multiple of an ordinary system, "×1.6". Kiosks have none. */
export const boostText = (node: MapNode): string =>
  node.boostFactor > 0 ? `×${node.boostFactor.toFixed(1)}` : 'None';
export const RISK_TEXT = ['', 'Calm', 'Mild', 'Tricky', 'Dangerous', 'Deadly'] as const;

/** Nodes the ship has been to, in order, ending with the current one. */
export function pathTaken(map: GalaxyMap, run: RunState): number[] {
  const seen = run.history.map((h) => h.nodeId).filter((id) => id !== run.nodeId && map.nodes[id]);
  return [...new Set([...seen, run.nodeId])];
}

export const hasScanner = (run: RunState) => run.perks.includes(TUNING.scannerPerk);

/** Whether name and pips are known: the next layer always, everything with the scanner. */
export function isCharted(node: MapNode, run: RunState): boolean {
  return node.layer <= run.layer + 1 || hasScanner(run);
}

export type ParState = 'ahead' | 'on' | 'behind';
export const PAR_TEXT: Record<ParState, string> = {
  ahead: 'Ahead of par',
  on: 'On par',
  behind: 'Below par',
};
/** Par for the leg ahead is par on arrival at the next layer; the flight display compares with the same number. */
export function parOf(map: GalaxyMap, run: RunState): { par: number; state: ParState } {
  const par = map.parW[Math.min(run.layer + 1, map.parW.length - 1)] ?? run.w;
  const diff = run.w - par;
  const state = Math.abs(diff) <= TUNING.onPar ? 'on' : diff > 0 ? 'ahead' : 'behind';
  return { par, state };
}

/** "8° to starboard": positive bearings lie toward +x, the pilot's right. */
export function bearingText(bearing: number): string {
  if (Math.abs(bearing) < TUNING.straight) return 'dead ahead';
  const degrees = Math.max(1, Math.round((Math.abs(bearing) * 180) / Math.PI));
  return `${degrees}° to ${bearing > 0 ? 'starboard' : 'port'}`;
}

/** What the pilot has to do about it, given the heading the ship leaves with. */
export function steerText(bearing: number, heading: number): string {
  const turn = bearing - heading;
  if (Math.abs(turn) < TUNING.straight) return 'We are already pointing at it';
  const degrees = Math.max(1, Math.round((Math.abs(turn) * 180) / Math.PI));
  return `Steer ${degrees}° ${turn > 0 ? 'right' : 'left'} from our exit`;
}
