import {
  DEFAULT_BALANCE,
  type GalaxyMap,
  type MapEdge,
  type MapNode,
  type RunState,
} from '@/contracts';

/** What the map screen works out from the run and the galaxy. Pure, so it can be tested without a page. */

const TUNING = {
  /** Closer to the redline than this counts as riding it. */
  atRedline: 0.03,
  /** Rows of a short run, home and the Diner included. */
  shortRun: 5,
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

/** 0 none, 1 bronze, 2 silver, 3 gold. */
export type Medal = NonNullable<RunState['history'][number]['medal']>;
export const MEDAL_TEXT = ['No medal', 'Bronze medal', 'Silver medal', 'Gold medal'] as const;
export function medalAt(run: RunState, nodeId: number): Medal {
  return run.history.filter((h) => h.nodeId === nodeId).at(-1)?.medal ?? 0;
}
export const starsOf = (run: RunState): number => run.stars ?? 0;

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

/** The most speed the ship can carry on the leg ahead (07-economy, point 9a), and whether it is there. */
export function redlineOf(map: GalaxyMap, run: RunState): { limit: number; riding: boolean } {
  const { par, run: rules } = DEFAULT_BALANCE;
  const next = map.parW[run.layer + 1];
  const limit = next === undefined ? rules.maxW : Math.min(rules.maxW, next + par.leadCap);
  return { limit, riding: run.w >= limit - TUNING.atRedline };
}

/** A first run has three stops (FB3, section 10). Its map opens on the next choice alone. */
export const isShortRun = (map: GalaxyMap): boolean => map.layers.length <= TUNING.shortRun;
