/** Splits the final score into the lines of 07-economy §9. */
import type { BalanceConfig, GalaxyMap, RunState } from '@/contracts';
import { formatStock } from '../../format';
import { isTowed, type Tally } from './state';
import { TEXT } from './text';

export interface ScoreLine {
  label: string;
  /** How many, when the line counts something. */
  count: string | null;
  points: number;
  /** One of the small things that a short screen adds up in a single line. */
  isSmall?: boolean;
}

/**
 * The lines always add up to `run.score`. What the history can prove comes first. The rest, which the run
 * state does not break down, is split by `tally` or shown as one line.
 */
export function scoreLines(
  run: RunState,
  map: GalaxyMap | null,
  tally: Tally | null,
  balance: BalanceConfig,
): ScoreLine[] {
  const s = balance.score;
  const total = Math.round(run.score);
  const lines: ScoreLine[] = [];
  let left = total;
  const add = (label: string, count: string | null, points: number, isSmall = false) => {
    // Never promise more than the total, for example while no score is kept yet.
    const shown = Math.min(Math.round(points), left);
    if (shown <= 0) return;
    // A count next to points it does not explain would mislead.
    lines.push({ label, count: shown < Math.round(points) ? null : count, points: shown, isSmall });
    left -= shown;
  };
  const isWon = run.status === 'won';
  if (isWon) {
    add(TEXT.lines.win, null, s.winBonus);
    add(TEXT.lines.snacks, formatStock(run.res.snacks), s.perRationLeft * run.res.snacks);
  }
  // The stage that ended the run earns no bonus for style, and braking at the finale is not a loss.
  const isLostInSystem = run.status === 'destroyed' || run.status === 'swallowed';
  const survived = run.history.filter(
    (stage, i) => stage.archetype !== 'sgrA' && !(isLostInSystem && i === run.history.length - 1),
  );
  const gained = survived.reduce((sum, stage) => sum + Math.max(0, stage.wOut - stage.wIn), 0);
  add(TEXT.lines.speed, `+${gained.toFixed(2)}`, s.perDw * gained);
  const flawless =
    survived.filter((stage) => stage.damageTaken === 0).length +
    run.history.filter(
      (stage) => isWon && !isTowed(run) && stage.archetype === 'sgrA' && stage.damageTaken === 0,
    ).length;
  add(TEXT.lines.flawless, String(flawless), s.flawlessStage * flawless);
  if (map) {
    const layerOf = new Map(map.nodes.map((node) => [node.id, node.layer]));
    const ahead = survived.filter(
      (stage) => stage.wOut > (map.parW[(layerOf.get(stage.nodeId) ?? 0) + 1] ?? Infinity),
    ).length;
    add(TEXT.lines.beatPar, String(ahead), s.beatPar * ahead);
  }
  if (tally) {
    add(TEXT.lines.perfects, String(tally.perfects), s.perfectSling * tally.perfects, true);
    add(TEXT.lines.pickups, String(tally.pickups), s.perPickup * tally.pickups, true);
    add(TEXT.lines.rings, String(tally.cleanRings), s.cleanRing * tally.cleanRings, true);
    add(TEXT.lines.demolished, String(tally.demolished), s.demolish * tally.demolished, true);
    add(TEXT.lines.flow, tally.flowSeconds.toFixed(0), s.perFlowSecond * tally.flowSeconds, true);
  }
  add(tally ? TEXT.lines.other : TEXT.lines.style, null, left, tally !== null);
  return lines;
}
