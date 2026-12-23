import type { BalanceConfig } from '@/contracts/balance';
import type { Rng } from '@/contracts/core-api';
import type { GalaxyMap } from '@/contracts/galaxy';
import type { RunConfig, RunState, UpgradeCard } from '@/contracts/run';
import type { SystemSpec } from '@/contracts/system';
import { DT } from '@/contracts/units';
import { hypot } from '@/core/dmath';
import { derive, makeRng } from '@/core/prng';
import { createAutopilot, cruiseSim } from '@/sim/cruise';
import * as rules from '@/sim/run';
import { transitSim } from '@/sim/transit';
import { cruisePlayer, noisyPlayer, type PlayerProfile } from '../policies';
import { SystemSolver } from '../solver';
import type { RunContent, RunTrace, StageTrace } from './types';

const TUNING = {
  /** A stage that runs longer than this is stuck, for example in an endless orbit. */
  maxStageSeconds: 240,
  maxFinaleTries: 20,
  /** Free flight used to rate an entry lane: how long, how often to look (ticks), cost of dying there. */
  laneSeconds: 40,
  laneEvery: 12,
  lossCost: 10,
  /** Below these the player buys supplies before upgrades. */
  lowSnacks: 2.5,
  lowHull: 2,
  /** What a map node's stars are worth to the player. */
  boostWeight: 1,
  riskWeight: 0.9,
  /** Turning toward a route costs fuel and rings. */
  turnWeight: 2,
  /** Upgrades the value rule likes most, best first. Anything else is bought when affordable. */
  wanted: ['anchor', 'hydroponics', 'pantry', 'plating', 'injector', 'coolant', 'thrusters'],
};

function chooseNode(run: RunState, map: GalaxyMap, profile: PlayerProfile): number {
  const hurt = run.res.hull <= TUNING.lowHull ? 1 : 0;
  const caution = 1 - profile.greed + hurt;
  const value = (to: number, bearing: number): number => {
    const { boost, risk } = map.nodes[to]!.preview;
    return (
      TUNING.boostWeight * boost -
      TUNING.riskWeight * caution * risk -
      TUNING.turnWeight * Math.abs(bearing - run.exitBearing)
    );
  };
  return map.edges
    .filter((e) => e.from === run.nodeId)
    .reduce((a, b) => (value(b.to, b.bearing) > value(a.to, a.bearing) ? b : a)).to;
}

/** Lanes are rated by the body speed met on the way through without input, less any damage taken. */
function chooseLane(run: RunState, spec: SystemSpec, balance: BalanceConfig): number {
  const centre = spec.entryLanes.findIndex((l) => l.label === 'centre');
  if (!rules.laneChoiceAllowed(run)) return centre;
  const rate = (lane: number): number => {
    const entry = rules.beginTransit(run, spec, lane, balance);
    const s = transitSim.create(spec, entry, run.stats, run.res, balance);
    const idle = { anchor: false, steer: 0, boost: false };
    const met = new Map<number, number>();
    while (s.outcome === null && s.t < TUNING.laneSeconds) {
      if (s.tick % TUNING.laneEvery === 0) {
        for (const { id, anchor } of spec.bodies) {
          if (!anchor || met.has(id)) continue;
          const b = transitSim.bodyState(spec, id, s.t, { x: 0, y: 0, vx: 0, vy: 0, radius: 0 });
          if (hypot(s.x - b.x, s.y - b.y) < anchor.ringRadius) met.set(id, hypot(b.vx, b.vy));
        }
      }
      transitSim.step(s, idle);
    }
    const lost = s.outcome === 'destroyed' || s.outcome === 'swallowed';
    const speeds = [...met.values()].reduce((sum, v) => sum + v, 0);
    return speeds - (lost ? TUNING.lossCost : s.damageTaken);
  };
  return spec.entryLanes.map((_, i) => i).reduce((a, b) => (rate(b) > rate(a) ? b : a), centre);
}

function chooseCard(run: RunState): number | null {
  const cards = run.offer!.cards;
  const score = (c: UpgradeCard): number => {
    if (!c.affordable) return -1;
    if (c.id === 'rations') return run.res.snacks < TUNING.lowSnacks ? 100 : 1;
    if (c.id === 'repair') return run.res.hull <= TUNING.lowHull ? 90 : 2;
    if (c.kind === 'supply') return 1;
    const rank = TUNING.wanted.indexOf(c.id);
    return rank < 0 ? 10 : 30 - rank;
  };
  const best = cards.reduce((a, b, i) => (score(b) > score(cards[a]!) ? i : a), 0);
  return score(cards[best]!) > 0 ? best : null;
}

/**
 * Plays one whole run with the real simulations. The same arguments always give the same trace.
 * `leadCap` tries a speed limit per stage: par on arrival at the next layer plus this much rapidity.
 */
export function playRun(
  config: RunConfig,
  profile: PlayerProfile,
  content: RunContent,
  balance: BalanceConfig,
  leadCap = Number.POSITIVE_INFINITY,
): RunTrace {
  const run = rules.createRun(config, balance);
  const map = content.map(config);
  const stream = (label: string, n: number): Rng =>
    makeRng(derive(config.seed, 'player', profile.name, label, n));
  const offers = makeRng(derive(config.seed, 'offers'));
  const stages: StageTrace[] = [];
  const bought: string[] = [];
  let endedIn: RunTrace['endedIn'] = 'transit';
  let seconds = 0;
  let tries = 0;

  while (run.phase !== 'ended') {
    if (run.phase === 'transit' || run.phase === 'finale') {
      endedIn = run.phase;
      if (tries++ > TUNING.maxFinaleTries + map.layers.length) {
        run.status = 'abandoned';
        break;
      }
      const spec = content.system(map, run.nodeId);
      const wIn = run.w;
      const lane = chooseLane(run, spec, balance);
      const entry = rules.beginTransit(run, spec, lane, balance);
      const parNext = map.parW[run.layer + 1] ?? balance.run.maxW;
      const maxW = Math.min(balance.run.maxW, parNext + leadCap);
      const posted = { ...balance, run: { ...balance.run, maxW } };
      const s = transitSim.create(spec, entry, run.stats, run.res, posted);
      const solver = new SystemSolver(spec, run.stats, posted);
      const pilot = noisyPlayer(profile, stream('transit', tries), { solver });
      pilot.reset(s);
      const input = { anchor: false, steer: 0, boost: false };
      while (s.outcome === null && s.t < TUNING.maxStageSeconds) {
        pilot.act(s, input);
        transitSim.step(s, input);
      }
      if (s.outcome === null) {
        run.status = 'abandoned';
        break;
      }
      const result = transitSim.result(s);
      const { layer } = run;
      const stage = rules.applyTransitResult(run, map, spec, result, 0, balance);
      seconds += result.systemSeconds;
      stages.push({
        layer,
        archetype: stage.archetype,
        parIn: map.parW[layer]!,
        wIn,
        wOut: result.w,
        dwPar: stage.dwPar,
        tethers: result.tethers,
        damage: result.damageTaken,
        seconds: result.systemSeconds,
        exitBearing: result.exitBearing,
        after: { ...run.res },
        transitRations: result.rationsUsed,
        snacksFound: result.collected.snacks,
        cruise: null,
      });
      if ((run as RunState).phase === 'upgrade') rules.makeOffer(run, spec, offers, balance);
    } else if (run.phase === 'upgrade') {
      const card = chooseCard(run);
      if (card !== null) bought.push(run.offer!.cards[card]!.id);
      rules.acceptCard(run, card, balance);
    } else if (run.phase === 'map') {
      rules.chooseDestination(run, map, chooseNode(run, map, profile));
      const leg = content.leg(map, run.nodeId);
      const { start, towed } = rules.beginCruise(run, map, balance);
      endedIn = 'tow';
      if (run.status !== 'active') break;
      endedIn = 'cruise';
      const s = cruiseSim.create(leg, start, run.stats, run.res, balance);
      const pilot = cruisePlayer(profile, stream('cruise', stages.length), createAutopilot());
      pilot.reset(s);
      const input = { yaw: 0, pitch: 0, boost: false };
      while (s.outcome === null) {
        pilot.act(s, input);
        cruiseSim.step(s, input);
      }
      const result = cruiseSim.result(s);
      rules.applyCruiseResult(run, map, result, balance);
      seconds += s.tick * DT;
      stages.at(-1)!.cruise = {
        w: start.w,
        damage: result.damageTaken,
        seconds: s.tick * DT,
        rations: result.rationsUsed,
        snacksFound: result.collected.snacks,
        towed: towed || result.towed,
        after: { ...run.res },
      };
    } else throw new Error(`playRun: unexpected phase ${run.phase}`);
  }
  return {
    seed: config.seed,
    profile: profile.name,
    status: run.status,
    layer: run.layer,
    layers: map.layers.length,
    endedIn,
    stages,
    bought,
    final: { ...run.res },
    seconds,
  };
}
