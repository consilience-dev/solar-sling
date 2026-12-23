import {
  DEFAULT_BALANCE,
  type GalaxyMap,
  type MapEdge,
  type MapNode,
  type RunState,
} from '@/contracts';
import { sinh } from '@/core';

/** What the map screen works out from the run and the galaxy. Pure, so it can be tested without a page. */

const TUNING = {
  /** Rations left after the leg at which the choice stops looking comfortable, then risky. */
  comfortable: 1.5,
  tight: 0.6,
  /** Rapidity difference that still counts as on schedule. */
  onSchedule: 0.06,
  /** Below this the heading needs no correction, radians. */
  straight: 0.02,
  scannerPerk: 'scanner',
};

/** Rations eaten on a leg flown at constant rapidity `w` (07-economy §2). */
export function legRations(
  legLy: number,
  w: number,
  tauStarYears: number,
  hungerMul: number,
): number {
  return (legLy / (tauStarYears * sinh(w))) * hungerMul;
}

export type Margin = 'good' | 'tight' | 'thin' | 'starve';
export function marginOf(rationsLeft: number): Margin {
  if (rationsLeft >= TUNING.comfortable) return 'good';
  if (rationsLeft >= TUNING.tight) return 'tight';
  return rationsLeft > 0 ? 'thin' : 'starve';
}
export const MARGIN_TEXT: Record<Margin, string> = {
  good: 'Plenty left over',
  tight: 'Cutting it close',
  thin: 'Crumbs left. Fly well.',
  starve: 'Not enough at this speed',
};

export interface Route {
  node: MapNode;
  edge: MapEdge;
  closed: boolean;
  /** Rations for the leg at the current speed, with the tow when one is owed. */
  cost: number;
  /** Rations of `cost` that pay for a tow. */
  tow: number;
  left: number;
  margin: Margin;
}

/** The choices open from where the ship is, west to east. */
export function routesFrom(
  map: GalaxyMap,
  run: RunState,
  closedNodes: readonly number[] = [],
): Route[] {
  const { hunger, run: rules } = DEFAULT_BALANCE;
  const tow =
    Math.abs(run.exitBearing) > rules.maxExitBearing ? hunger.towRations * run.stats.hungerMul : 0;
  return map.edges
    .filter((e) => e.from === run.nodeId)
    .flatMap((edge) => {
      const node = map.nodes[edge.to];
      if (!node) return [];
      const cost = legRations(edge.legLy, run.w, map.tauStarYears, run.stats.hungerMul) + tow;
      const left = run.res.snacks - cost;
      return [
        {
          node,
          edge,
          closed: closedNodes.includes(node.id),
          cost,
          tow,
          left,
          margin: marginOf(left),
        },
      ];
    })
    .sort((a, b) => a.node.lateral - b.node.lateral);
}

/** Where the cursor starts: the lifeline if there is one, else the open route with the least steering. */
export function suggestedRoute(routes: readonly Route[], exitBearing: number): Route | undefined {
  const turn = (r: Route) => Math.abs(r.edge.bearing - exitBearing);
  const open = routes.filter((r) => !r.closed);
  return (
    open.find((r) => r.node.lifeline) ?? [...open].sort((a, b) => turn(a) - turn(b))[0] ?? routes[0]
  );
}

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

export type Schedule = 'ahead' | 'on' | 'behind';
export const SCHEDULE_TEXT: Record<Schedule, string> = {
  ahead: 'Ahead of schedule',
  on: 'On schedule',
  behind: 'Falling behind',
};
export const BEHIND_NOTE = 'The next legs will cost more snacks';

/** Par for the leg ahead is par on arrival at the next layer; the flight display compares with the same number. */
export function scheduleOf(map: GalaxyMap, run: RunState): { par: number; state: Schedule } {
  const par = map.parW[Math.min(run.layer + 1, map.parW.length - 1)] ?? run.w;
  const diff = run.w - par;
  const state = Math.abs(diff) <= TUNING.onSchedule ? 'on' : diff > 0 ? 'ahead' : 'behind';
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
