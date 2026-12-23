/** Creating and copying the prototype's state, and what a run carries from system to system. */
import type { BalanceConfig } from '@/contracts';
import { DEFAULT_BALANCE, DT, ShipMode } from '@/contracts';
import { cos, sin, sinh } from '@/core/dmath';
import { clone, copyInto, create } from '@/sim/transit/state';
import { TUNING } from '../tuning';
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
  spin: { from: 0, turns: 0, red: 0, climb: 1 },
};

export const newRun = (): RunState => ({
  system: 0,
  w: TUNING.speed.startW,
  hull: TUNING.hull.max,
  fuel: TUNING.fuel.start,
  rungs: 0,
  topW: TUNING.speed.startW,
  stars: [],
  seconds: 0,
});

/** Stars for leaving with rapidity `w` after entering with `wEntry`. */
export const starsFor = (wEntry: number, w: number): number =>
  TUNING.stars.filter((gain) => w - wEntry >= gain - 1e-9).length;

export function enterSystem(system: ProtoSystem, run: RunState): ProtoState {
  const { speed, hull, boost, fuel } = TUNING;
  const balance: BalanceConfig = {
    ...DEFAULT_BALANCE,
    run: { ...DEFAULT_BALANCE.run, minW: speed.minW, maxW: speed.maxW },
  };
  const { spec, entry } = system;
  const base = create(
    { ...spec, entryLanes: [{ offset: entry.offset, label: 'centre' }] },
    { lane: 0, w: run.w },
    {
      ...balance.ship,
      maxHull: hull.max,
      maxFuel: fuel.max,
      maxBoost: boost.charges,
      anchorRingMul: 1,
    },
    { fuel: run.fuel, snacks: 0, scrap: 0, exotic: 0, boost: boost.charges, hull: run.hull },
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
    wEntry: base.w,
    topW: run.topW,
    rungs: run.rungs,
    used: new Uint8Array(spec.bodies.length),
    inRim: false,
    log: [],
  });
}

/** The run after this system, to enter the next one with. Call once `outcome` is set. */
export function leaveSystem(s: ProtoState): RunState {
  if (s.outcome === null) throw new Error('proto: the system is not over yet');
  const through = s.mode === ShipMode.Exited;
  return {
    system: s.run.system + (through ? 1 : 0),
    w: s.w,
    hull: s.res.hull,
    fuel: s.res.fuel,
    rungs: s.rungs,
    topW: s.topW,
    stars: through ? [...s.run.stars, starsFor(s.wEntry, s.w)] : [...s.run.stars],
    seconds: s.run.seconds + s.tick * DT,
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
  dst.wEntry = src.wEntry;
  dst.topW = src.topW;
  dst.rungs = src.rungs;
  if (dst.used.length === src.used.length) dst.used.set(src.used);
  else dst.used = src.used.slice();
  dst.inRim = src.inRim;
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
