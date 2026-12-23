/** Creating and copying the prototype's state, and what a run carries from system to system. */
import type { BalanceConfig } from '@/contracts';
import { DEFAULT_BALANCE, DT, ShipMode } from '@/contracts';
import { cos, sin, sinh } from '@/core/dmath';
import { clone, copyInto, create } from '@/sim/transit/state';
import { difficultyOf, TUNING } from '../tuning';
import type { HoldState, ProtoState, ProtoSystem, RunState } from '../types';

const NO_HOLD: HoldState = {
  time: 0,
  stage: 'white',
  promise: 0,
  pays: 0,
  inWindow: false,
  windowAngle: 0,
  used: false,
  full: false,
  snapAt: 0,
  left: 0,
  length: 0,
  kick: 0,
  startRadius: 0,
  leadsTo: null,
  sinceGreen: 0,
  hadGreen: false,
  greenFor: 0,
  spin: { from: 0, turns: 0, red: 0, climb: 1 },
};

export const newRun = (): RunState => ({
  system: 0,
  w: TUNING.speed.startW,
  hull: TUNING.hull.max,
  fuel: difficultyOf(0).fuelStart,
  boost: 0,
  wrecks: 0,
  rungs: 0,
  topW: TUNING.speed.startW,
  stars: [],
  seconds: 0,
});

/** Rapidity that MAX at every world of the best way adds, as far as the cap on speed lets it. */
function bestGain(system: ProtoSystem, wEntry: number): number {
  const { route, bodies, best } = system;
  const ids = route ?? bodies.keys();
  let sum = best ?? 0;
  if (best === undefined) for (const id of ids) sum += bodies[id]?.value ?? 0;
  return Math.min(sum, TUNING.speed.maxW - wEntry);
}

/** Rapidity to gain in this system for one, two and three stars. */
export function starGains(s: Pick<ProtoState, 'system' | 'run' | 'wEntry'>): number[] {
  const best = bestGain(s.system, s.wEntry);
  return difficultyOf(s.run.system).starShares.map((share) => share * best);
}

/** Stars for leaving through the gate right now. The third one also needs a flight without a hit. */
export function starsNow(s: Pick<ProtoState, 'system' | 'run' | 'wEntry' | 'w' | 'hits'>): number {
  const met = starGains(s).filter((gain) => s.w - s.wEntry >= gain - 1e-9).length;
  return Math.min(met, s.hits > 0 ? 2 : 3);
}

export function enterSystem(system: ProtoSystem, run: RunState): ProtoState {
  const { speed, hull, fuel } = TUNING;
  const balance: BalanceConfig = {
    ...DEFAULT_BALANCE,
    run: { ...DEFAULT_BALANCE.run, minW: speed.minW, maxW: speed.maxW },
  };
  const { spec, entry } = system;
  const { fuelStart, boostMax } = difficultyOf(run.system);
  const tank = Math.max(run.fuel, fuelStart);
  const charges = Math.min(run.boost, boostMax);
  const base = create(
    { ...spec, entryLanes: [{ offset: entry.offset, label: 'centre' }] },
    { lane: 0, w: run.w },
    {
      ...balance.ship,
      maxHull: hull.max,
      maxFuel: fuel.max,
      maxBoost: boostMax,
      anchorRingMul: 1,
    },
    { fuel: tank, snacks: 0, scrap: 0, exotic: 0, boost: charges, hull: run.hull },
    balance,
  );
  base.spec = spec;
  base.bearing = entry.bearing;
  base.px = sinh(base.w) * sin(entry.bearing);
  base.py = sinh(base.w) * cos(entry.bearing);
  return Object.assign(base, {
    system,
    run: { ...run, stars: [...run.stars] },
    hold: { ...NO_HOLD, spin: { ...NO_HOLD.spin } },
    turns: 0,
    clock: 1,
    hits: 0,
    wEntry: base.w,
    topW: run.topW,
    rungs: run.rungs,
    used: new Uint8Array(spec.bodies.length),
    passing: -1,
    log: [],
  });
}

/**
 * The run after this system, to enter the next one with. Call once `outcome` is set.
 * A wreck gives the run as it entered this system, with some hull at least, to fly it again, with the clock running on.
 */
export function leaveSystem(s: ProtoState): RunState {
  if (s.outcome === null) throw new Error('proto: the system is not over yet');
  const through = s.mode === ShipMode.Exited;
  const seconds = s.run.seconds + s.tick * DT;
  if (!through) {
    const { run } = s;
    const hull = Math.max(run.hull, TUNING.hull.retry);
    return { ...run, hull, stars: [...run.stars], topW: s.topW, wrecks: run.wrecks + 1, seconds };
  }
  return {
    system: s.run.system + 1,
    w: s.w,
    hull: s.res.hull,
    fuel: s.res.fuel,
    boost: s.res.boost,
    wrecks: s.run.wrecks,
    rungs: s.rungs,
    topW: s.topW,
    stars: [...s.run.stars, starsNow(s)],
    seconds,
  };
}

/** Copies a state over another one of the same system. For the previous frame that drawing blends from. */
export function copyState(dst: ProtoState, src: ProtoState): void {
  copyInto(dst, src);
  dst.system = src.system;
  dst.run = src.run;
  Object.assign(dst.hold, src.hold, { spin: { ...src.hold.spin } });
  dst.turns = src.turns;
  dst.clock = src.clock;
  dst.hits = src.hits;
  dst.wEntry = src.wEntry;
  dst.topW = src.topW;
  dst.rungs = src.rungs;
  if (dst.used.length === src.used.length) dst.used.set(src.used);
  else dst.used = src.used.slice();
  dst.passing = src.passing;
  dst.log = [...src.log];
}

export function cloneState(s: ProtoState): ProtoState {
  const copy = {
    ...s,
    ...clone(s),
    hold: { ...s.hold, spin: { ...s.hold.spin } },
    used: s.used.slice(),
  } as ProtoState;
  copyState(copy, s);
  return copy;
}
