import { REGION_NAMES } from '@/content';
import type {
  BalanceConfig,
  CruiseState,
  GameMode,
  HudModel,
  ReleasePreview,
  Resources,
  TransitState,
} from '@/contracts';
import { C_SU, ShipMode } from '@/contracts';
import { run as runLogic } from '@/sim';
import type { Session } from './types';

export const EMPTY_HUD: HudModel = {
  mode: 'boot',
  beta: 0,
  gamma: 1,
  w: 0,
  parW: 0,
  fuel: 0,
  maxFuel: 0,
  hull: 0,
  maxHull: 0,
  snacks: 0,
  maxSnacks: 0,
  boost: 0,
  maxBoost: 0,
  scrap: 0,
  exotic: 0,
  heat: 0,
  tetherHeat: 0,
  tethered: false,
  dwPreview: null,
  shipYears: 0,
  galaxyYears: 0,
  distanceLy: 0,
  legCostPreview: null,
  systemName: '',
  regionName: '',
  ringsPassed: 0,
  ringsTotal: 0,
  score: 0,
};

/** Fields that read the same in every mode of a run. */
function base(
  session: Session,
  mode: GameMode,
  w: number,
  res: Resources,
  balance: BalanceConfig,
): HudModel {
  const { run, map } = session;
  const node = map.nodes[run.nodeId]!;
  // The target to leave this system with, which is also par for the leg that follows.
  const parLayer = Math.min(run.layer + 1, map.parW.length - 1);
  return {
    ...EMPTY_HUD,
    mode,
    w,
    beta: Math.tanh(w),
    gamma: Math.cosh(w),
    parW: map.parW[parLayer]!,
    limitW: runLogic.stageMaxW(run.layer, map, balance),
    stars: run.stars ?? 0,
    hungerOff: balance.difficulty[run.config.difficulty].starve === 'off',
    fuel: res.fuel,
    maxFuel: run.stats.maxFuel,
    hull: res.hull,
    maxHull: run.stats.maxHull,
    snacks: res.snacks,
    maxSnacks: run.stats.maxSnacks,
    boost: res.boost,
    maxBoost: run.stats.maxBoost,
    scrap: res.scrap,
    exotic: res.exotic,
    shipYears: run.shipYears,
    galaxyYears: run.galaxyYears,
    distanceLy: run.distanceLy,
    systemName: node.name,
    regionName: REGION_NAMES[node.region],
    score: run.score,
  };
}

export const menuHud = (session: Session, mode: GameMode, balance: BalanceConfig): HudModel =>
  base(session, mode, session.run.w, session.run.res, balance);

/**
 * Rapidity that sets the pace of the game. On the line the true one swings with the planet's motion, so this
 * stays at the speed of the grab, or the clock would lurch.
 */
export const paceRapidity = (s: TransitState): number =>
  s.mode === ShipMode.Tethered ? s.tWIn : s.w;

export function transitHud(
  session: Session,
  mode: GameMode,
  s: TransitState,
  preview: ReleasePreview | null,
  balance: BalanceConfig,
): HudModel {
  const { run, map, spec } = session;
  const yearsPerSecond = balance.hunger.transitRationsPerSecond * map.tauStarYears;
  const { boostFactor } = map.nodes[run.nodeId]!;
  return {
    // On the line this is the speed the ship would leave with now: it climbs with the winding and peaks at
    // the best moment to let go.
    ...base(session, mode, s.w, s.res, balance),
    heat: s.heat,
    tethered: preview !== null,
    tetherHeat: preview ? Math.min(1, s.tSweep / s.stats.maxTetherAngle) : 0,
    dwPreview: preview ? preview.dw : null,
    spin: preview ? (C_SU * Math.tanh(s.tWRel)) / s.tRadius : 0,
    combo: s.combo,
    medalNow: spec ? runLogic.medalFor(s.dwEarned, spec.dwPar, boostFactor, balance) : 0,
    shipYears: run.shipYears + s.properSeconds * yearsPerSecond,
    // The same sum as the run adds when the stage ends, so the clock does not jump there.
    galaxyYears: run.galaxyYears + s.t * yearsPerSecond,
  };
}

export function cruiseHud(session: Session, s: CruiseState, balance: BalanceConfig): HudModel {
  const { run, map } = session;
  const { leg } = s;
  const rings = ringProgress(s);
  const target = map.nodes.find((n) => n.id === s.targetNode);
  const from = map.nodes[leg.fromNode]!;
  const along = Math.min(1, Math.max(0, s.z / leg.length));
  return {
    ...base(session, 'cruise', s.w, s.res, balance),
    heat: s.heat,
    shipYears: run.shipYears + s.shipYears,
    galaxyYears: run.galaxyYears + s.galaxyYears,
    distanceLy: run.distanceLy + ((target?.radiusLy ?? run.distanceLy) - run.distanceLy) * along,
    systemName: target?.name ?? '',
    regionName: REGION_NAMES[(along < 0.5 ? from : (target ?? from)).region],
    ringsPassed: rings.passed,
    flow: s.flowActive,
    dodgeReady: 1 - Math.min(1, s.dodgeCooldown / s.balance.cruise.dodgeCooldown),
    ringsTotal: rings.total,
  };
}

/** Rings of the chosen destination: `ringState` holds all destinations one after the other. */
export function ringProgress(s: CruiseState): { passed: number; total: number } {
  let first = 0;
  for (const d of s.leg.destinations) {
    const total = d.rings.length / 3;
    if (d.nodeId === s.targetNode) {
      const passed = s.ringState.slice(first, first + total).filter((state) => state === 1).length;
      return { passed, total };
    }
    first += total;
  }
  return { passed: 0, total: 0 };
}
