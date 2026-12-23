/** Medals, stars and the table at the diner (FB1 section E). */
import type { BalanceConfig } from '@/contracts/balance';
import type { CruiseResult } from '@/contracts/cruise';
import type { GalaxyMap } from '@/contracts/galaxy';
import type { RunState, StageResult } from '@/contracts/run';
import type { TransitResult } from '@/contracts/transit';

const TUNING = {
  /** Clean rings on one leg that earn its first star. */
  cleanRingsForStar: 3,
  /** Seconds to dock at the diner for its second star, when the balance does not say. */
  finaleParSeconds: 60,
};

/** Most stars to be had in a system or the finale, and on a leg. */
const STARS_PER_STAGE = 3;
const STARS_PER_LEG = 2;

/** 0 none, 1 bronze, 2 silver, 3 gold. Also the number of stars it is worth. */
export type Medal = 0 | 1 | 2 | 3;
/** Where the crew is seated, by how well they flew. */
export type Table = 'counter' | 'booth' | 'chef';
const TABLES: readonly Table[] = ['counter', 'booth', 'chef'];

/** The medal for earning `dwEarned` of rapidity in a system. Also what the HUD shows while it is flown. */
export function medalFor(
  dwEarned: number,
  dwPar: number,
  boostFactor: number,
  balance: BalanceConfig,
): Medal {
  const target = dwPar * boostFactor;
  if (!(target > 0)) return 0;
  const ratio = dwEarned / target;
  const { bronze, silver, gold } = balance.medals;
  if (ratio >= gold) return 3;
  if (ratio >= silver) return 2;
  return ratio >= bronze ? 1 : 0;
}

/**
 * Stars for docking at the diner: one for making it, one for doing it quickly, and one for daring to
 * arrive at par speed or faster, all of which has to be braked away. `attempts` are all approaches of
 * this run, the docking included: the clock runs across them, and the speed of the first one counts.
 */
export function finaleStars(
  attempts: readonly StageResult[],
  parIn: number,
  balance: BalanceConfig,
): Medal {
  const seconds = attempts.reduce((sum, a) => sum + a.systemSeconds, 0);
  const limit = balance.medals.finaleParSeconds ?? TUNING.finaleParSeconds;
  const quick = seconds <= limit ? 1 : 0;
  const daring = attempts[0]!.wIn >= parIn ? 1 : 0;
  return (1 + quick + daring) as Medal;
}

/** Stars for a finished leg: one for enough clean rings, one for taking the exotic prize out of its hazards. */
export function legStars(result: CruiseResult): number {
  const clean = result.cleanRings >= TUNING.cleanRingsForStar ? 1 : 0;
  return clean + (result.collected.exotic >= 1 ? 1 : 0);
}

export const earnedRapidity = (result: TransitResult): number => result.dwEarned ?? result.dwGained;

/** Pays the prize money of a medal. Systems with more to offer are more dangerous and pay more scrap. */
export function payMedal(
  run: RunState,
  medal: Medal,
  boostFactor: number,
  balance: BalanceConfig,
): void {
  if (medal === 0) return;
  const { scrap, exotic } = balance.medals;
  run.res.scrap += Math.round(scrap[medal - 1]! * boostFactor);
  run.res.exotic += exotic[medal - 1]!;
}

/** All stars that could be earned on the route of this run. A visited outpost has none to give. */
export function starsOnOffer(run: Pick<RunState, 'history'>, map: GalaxyMap): number {
  const layers = map.layers.length;
  const outposts = new Set(
    run.history.filter((s) => s.archetype === 'outpost').map((s) => s.nodeId),
  ).size;
  return (layers - outposts) * STARS_PER_STAGE + (layers - 1) * STARS_PER_LEG;
}

/** True for a crew that the diner's tow truck brought in. Docking always earns a star there. */
export function wasTowedIn(run: Pick<RunState, 'history'>, map: GalaxyMap): boolean {
  const last = run.history.at(-1);
  return last?.medal === 0 && map.layers.at(-1)!.includes(last.nodeId);
}

/** The table a crew with these stars gets. Everyone who arrives is seated, a towed crew at the counter. */
export function tableFor(
  run: Pick<RunState, 'history' | 'stars'>,
  map: GalaxyMap,
  balance: BalanceConfig,
): { table: Table; stars: number; onOffer: number } {
  const stars = run.stars ?? 0;
  const onOffer = starsOnOffer(run, map);
  const share = onOffer > 0 ? stars / onOffer : 0;
  if (wasTowedIn(run, map)) return { table: 'counter', stars, onOffer };
  const seated = balance.medals.tableFractions.filter((f) => share >= f).length;
  return { table: TABLES[Math.max(0, seated - 1)]!, stars, onOffer };
}
