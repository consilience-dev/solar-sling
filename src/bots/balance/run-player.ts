import type { BalanceConfig } from '@/contracts/balance';
import type { SkillProfile } from '@/contracts/bots';
import type { Rng } from '@/contracts/core-api';
import type { GalaxyMap } from '@/contracts/galaxy';
import type { RunConfig, RunState, UpgradeCard } from '@/contracts/run';
import type { SystemSpec } from '@/contracts/system';
import { DT } from '@/contracts/units';
import { derive, makeRng } from '@/core/prng';
import { cruiseSim } from '@/sim/cruise';
import * as rules from '@/sim/run';
import { transitSim } from '@/sim/transit';
import { createCruisePlayer } from './cruise-player';
import { createTransitPlayer, rateLane } from './transit-player';
import type { RunContent, RunTrace, StageTrace } from './types';

const TUNING = {
  /** A stage that runs longer than this is stuck, for example in an endless orbit. */
  maxStageSeconds: 240,
  maxFinaleTries: 20,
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

function chooseNode(run: RunState, map: GalaxyMap, profile: SkillProfile): number {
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

function chooseLane(run: RunState, spec: SystemSpec, balance: BalanceConfig): number {
  const centre = spec.entryLanes.findIndex((l) => l.label === 'centre');
  if (!rules.laneChoiceAllowed(run)) return centre;
  const rate = (lane: number): number => {
    const entry = rules.beginTransit(run, spec, lane, balance);
    return rateLane(transitSim.create(spec, entry, run.stats, run.res, balance));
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

/** Plays one whole run with the real simulations. The same arguments always give the same trace. */
export function playRun(
  config: RunConfig,
  profile: SkillProfile,
  content: RunContent,
  balance: BalanceConfig,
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
      const s = transitSim.create(spec, entry, run.stats, run.res, balance);
      const pilot = createTransitPlayer(
        profile,
        stream('transit', tries),
        map.nodes[run.nodeId]!.archetype,
      );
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
      const pilot = createCruisePlayer(profile, stream('cruise', stages.length));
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
