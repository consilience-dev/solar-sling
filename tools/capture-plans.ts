/**
 * Expert flights for video captures: lively ace plans with the input for every tick.
 *
 *   npx tsx tools/capture-plans.ts [--out out/capture-plans] [--archetypes redDwarf,binary] [--seeds 6]
 *                                  [--first 0] [--tier 0.3] [--reel-auto 0.6 --reel-k 0.9 --max-tether-pi 7]
 *                                  [--redline]
 *   npx tsx tools/capture-plans.ts --check <folder>
 *
 * Writes the home system at the start speed and the liveliest flight of each archetype, one JSON file each.
 * `tape` has the form of the app's `Tape<TransitInput>`, so `__sling.playTape({ transit: file.tape })` plays it.
 * With --redline the speed limit is the posted one of the layer in a Snack run, as in the app, not `run.maxW`.
 * Every file is read back and flown again before the tool reports it. `--check` only does that.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { flyPolicy, planFollower, type SolvedPlan, SystemSolver } from '../src/bots';
import {
  ARCHETYPE_IDS,
  type ArchetypeId,
  type BalanceConfig,
  DEFAULT_BALANCE,
  type Resources,
  type ShipStats,
  type SystemSpec,
  TICK_HZ,
  type TransitEntry,
  type TransitInput,
  type TransitState,
} from '../src/contracts';
import { generateSystem, homeSystem } from '../src/gen/systems';
import { SAMPLE_CONTEXT, sampleNode } from '../src/gen/systems/testing';
import { transitSim } from '../src/sim/transit';
import type { SimState } from '../src/sim/transit/state';

const TUNING = {
  version: 1,
  maxSwings: 10,
  maxSeconds: 60,
  budget: 4_000_000,
  /** Searches per lane, each from another random seed. */
  searches: 2,
  /** Legs of a run beyond those between disk layers. */
  coreLegs: 2,
  /** What makes a flight good to watch. Times are in sim seconds. */
  lively: {
    swing: 1,
    enoughSwings: 8,
    reeled: 0.5,
    enoughReeled: 3,
    firstGrab: -0.4,
    quiet: -0.3,
    gain: 0.5,
  },
  /** Bodies revisited look repetitive, so only different ones count in full. */
  repeat: 0.5,
};

export interface TapeRun {
  ticks: number;
  input: Required<TransitInput>;
}

export interface CapturePlan {
  version: number;
  /** Where the system comes from. For home the seed is that of the map node, which only sets colours. */
  system: { kind: 'home' | 'generated'; archetype: ArchetypeId; seed: number; tier: number };
  /** `entry.lane` is an index into `spec.entryLanes`. */
  entry: TransitEntry;
  /** The full arguments of `transitSim.create`, so that a replay does not depend on generators or tuning. */
  spec: SystemSpec;
  stats: ShipStats;
  resources: Resources;
  balance: BalanceConfig;
  plan: SolvedPlan;
  summary: {
    swings: number;
    reeled: number;
    /** Sim seconds. */
    firstGrab: number;
    longestQuiet: number;
    seconds: number;
    wOut: number;
    /** `dwEarned` in units of `spec.dwPar`. */
    gainInPar: number;
  };
  tape: TapeRun[];
  final: { tick: number; outcome: string | null; x: number; y: number; w: number; hash: number };
}

const finalOf = (s: TransitState): CapturePlan['final'] => ({
  tick: s.tick,
  outcome: s.outcome,
  x: s.x,
  y: s.y,
  w: s.w,
  hash: transitSim.hash(s),
});

/** Flies the tape in a fresh sim and returns where it ends. */
export function replay(file: CapturePlan): CapturePlan['final'] {
  const { spec, entry, stats, resources, balance, tape } = file;
  const s = transitSim.create(spec, entry, stats, { ...resources }, balance);
  for (const { ticks, input } of tape) {
    for (let i = 0; i < ticks && s.outcome === null; i++) transitSim.step(s, input);
  }
  return finalOf(s);
}

function record(solver: SystemSolver, entry: TransitEntry, plan: SolvedPlan) {
  const start = solver.launch(entry);
  const resources = { ...start.res };
  const follow = planFollower(plan);
  const tape: TapeRun[] = [];
  flyPolicy(start, {
    reset: follow.reset,
    act(state, out) {
      follow.act(state, out);
      const input = { anchor: out.anchor, steer: out.steer, boost: out.boost, reel: out.reel ?? 0 };
      const last = tape.at(-1);
      if (last && JSON.stringify(last.input) === JSON.stringify(input)) last.ticks++;
      else tape.push({ ticks: 1, input });
    },
  });
  return { state: start as SimState, tape, resources };
}

function summarize(plan: SolvedPlan, spec: SystemSpec): CapturePlan['summary'] {
  let quiet = 0;
  let free = 0;
  for (const { engageTick, releaseTick } of plan.slings) {
    quiet = Math.max(quiet, engageTick - free);
    free = releaseTick;
  }
  return {
    swings: plan.slings.length,
    reeled: plan.slings.filter((s) => (s.reel ?? 0) !== 0).length,
    firstGrab: (plan.slings[0]?.engageTick ?? plan.ticks) / TICK_HZ,
    longestQuiet: Math.max(quiet, plan.ticks - free) / TICK_HZ,
    seconds: plan.ticks / TICK_HZ,
    wOut: plan.wOut,
    gainInPar: spec.dwPar > 0 ? plan.earned / spec.dwPar : 0,
  };
}

function liveliness(plan: SolvedPlan, spec: SystemSpec): number {
  const t = TUNING.lively;
  const s = summarize(plan, spec);
  const bodies = new Set(plan.slings.map((p) => p.body)).size;
  const swings = bodies + TUNING.repeat * (s.swings - bodies);
  return (
    t.swing * Math.min(swings, t.enoughSwings) +
    t.reeled * Math.min(s.reeled, t.enoughReeled) +
    t.firstGrab * s.firstGrab +
    t.quiet * s.longestQuiet +
    t.gain * s.gainInPar
  );
}

/** The liveliest flight found through a system, whichever lane it starts in, with its score. */
export function capture(
  spec: SystemSpec,
  system: CapturePlan['system'],
  w: number,
  balance: BalanceConfig,
  options: { lanes?: number[]; steer?: boolean; budget?: number; searches?: number } = {},
): { file: CapturePlan; score: number } | null {
  const solver = new SystemSolver(spec, balance.ship, balance);
  let best: { plan: SolvedPlan; score: number } | null = null;
  for (const lane of options.lanes ?? spec.entryLanes.map((_, i) => i)) {
    for (let seed = 1; seed <= (options.searches ?? TUNING.searches); seed++) {
      const plan = solver.ace(
        { lane, w },
        {
          seed,
          steer: options.steer,
          budget: options.budget ?? TUNING.budget,
          maxSlings: TUNING.maxSwings,
          maxSeconds: Math.max(TUNING.maxSeconds, solver.stageSeconds(w)),
        },
      );
      if (plan === null) continue;
      const score = liveliness(plan, spec);
      if (best === null || score > best.score) best = { plan, score };
    }
  }
  if (best === null) return null;
  const { plan, score } = best;
  const entry = { lane: plan.lane, w };
  const { state, tape, resources } = record(solver, entry, plan);
  const file: CapturePlan = {
    version: TUNING.version,
    system,
    entry,
    spec,
    stats: balance.ship,
    resources,
    balance,
    plan,
    summary: summarize(plan, spec),
    tape,
    final: finalOf(state),
  };
  return { file, score };
}

export const sameEnd = (a: CapturePlan['final'], b: CapturePlan['final']): boolean =>
  a.hash === b.hash && a.tick === b.tick && a.outcome === b.outcome;

/** Reads every plan in a folder and flies it again. Returns false when one ends elsewhere. */
function check(folder: string): boolean {
  let ok = true;
  for (const name of readdirSync(folder).filter((f) => f.endsWith('.json'))) {
    const file = JSON.parse(readFileSync(resolve(folder, name), 'utf8')) as CapturePlan;
    const got = replay(file);
    const same = sameEnd(got, file.final);
    ok &&= same;
    const { swings, reeled, firstGrab, longestQuiet, seconds, wOut, gainInPar } = file.summary;
    console.log(
      `${same ? 'same  ' : 'DIFFER'} ${name.padEnd(28)} lane ${file.entry.lane}, w ${file.entry.w.toFixed(2)} to ${wOut.toFixed(2)}, ` +
        `${swings} swings (${reeled} reeled), first grab ${firstGrab.toFixed(1)} s, longest quiet ${longestQuiet.toFixed(1)} s, ` +
        `${seconds.toFixed(1)} s, gain ${gainInPar.toFixed(2)} par, hash ${got.hash}`,
    );
  }
  return ok;
}

function main(): void {
  const { values } = parseArgs({
    options: {
      out: { type: 'string', default: 'out/capture-plans' },
      check: { type: 'string' },
      archetypes: { type: 'string', default: 'sunlike,redDwarf,binary,blueGiant' },
      seeds: { type: 'string', default: '6' },
      first: { type: 'string', default: '0' },
      tier: { type: 'string', default: '0.3' },
      redline: { type: 'boolean', default: false },
      'reel-auto': { type: 'string' },
      'reel-k': { type: 'string' },
      'max-tether-pi': { type: 'string' },
    },
  });
  if (values.check !== undefined) {
    if (!check(values.check)) process.exitCode = 1;
    return;
  }
  const { transit, ship } = DEFAULT_BALANCE;
  const laps = values['max-tether-pi'];
  const balance: BalanceConfig = {
    ...DEFAULT_BALANCE,
    transit: {
      ...transit,
      reelAuto: Number(values['reel-auto'] ?? transit.reelAuto),
      reelK: Number(values['reel-k'] ?? transit.reelK),
    },
    ship: {
      ...ship,
      maxTetherAngle: laps === undefined ? ship.maxTetherAngle : Number(laps) * Math.PI,
    },
  };
  const context = { ...SAMPLE_CONTEXT, balance };
  mkdirSync(values.out, { recursive: true });
  const save = (name: string, file: CapturePlan) =>
    writeFileSync(resolve(values.out, `${name}.json`), `${JSON.stringify(file)}\n`);

  const { startW, endParW, diskLayersSnack, maxW } = balance.run;
  /** The posted speed limit for a ship that enters at par: `stageMaxW` of the run logic. */
  const limited = (wIn: number): BalanceConfig => {
    if (!values.redline) return balance;
    const parStep = (endParW - startW) / (diskLayersSnack + TUNING.coreLegs);
    const redline = Math.min(maxW, wIn + parStep + balance.par.leadCap);
    return { ...balance, run: { ...balance.run, maxW: redline } };
  };
  const home = capture(
    homeSystem(sampleNode('sunlike', 1, 0), context),
    { kind: 'home', archetype: 'sunlike', seed: 1, tier: 0 },
    startW,
    limited(startW),
    // The first stage of a run always starts in the centre. Without steering it needs no full tank.
    { lanes: [1], steer: false, searches: 3 * TUNING.searches },
  );
  if (home !== null) save('home', home.file);

  const tier = Number(values.tier);
  const w = startW + (endParW - startW) * tier;
  for (const archetype of values.archetypes.split(',') as ArchetypeId[]) {
    if (!ARCHETYPE_IDS.includes(archetype)) throw new Error(`unknown archetype '${archetype}'`);
    let best: ReturnType<typeof capture> = null;
    for (let i = 0; i < Number(values.seeds); i++) {
      const seed = Number(values.first) + i;
      const spec = generateSystem(sampleNode(archetype, seed, tier), context);
      const found = capture(spec, { kind: 'generated', archetype, seed, tier }, w, limited(w));
      if (found !== null && (best === null || found.score > best.score)) best = found;
    }
    if (best === null) console.log(`${archetype}: no plan found`);
    else save(archetype, best.file);
  }
  if (!check(values.out)) process.exitCode = 1;
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
