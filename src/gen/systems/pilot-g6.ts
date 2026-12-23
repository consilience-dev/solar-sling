/**
 * A pilot that chains swings in the real Transit sim, and a report of how a stage plays. Test support
 * only. It looks a few seconds ahead with copies of the sim, so it sees no more than what will happen.
 */
import { type BalanceConfig, DEFAULT_BALANCE } from '@/contracts/balance';
import type { SystemSpec } from '@/contracts/system';
import {
  ShipMode,
  type TransitInput,
  type TransitOutcome,
  type TransitState,
} from '@/contracts/transit';
import { DT } from '@/contracts/units';
import { cosh, exp, log, makeRng } from '@/core';
import { transitSim } from '@/sim/transit';
import { parEntryW } from './kit';
import type { GenParams } from './types';

export interface Skill {
  /** Reel inputs considered for a whole hold: 0 lets the line shorten by itself, +1 pulls, -1 lets out. */
  reels: readonly number[];
  /** Seconds between the release times considered. */
  grid: number;
  /** Largest error of a release, s. Random, but the same on every run. */
  miss: number;
  /** How many of the best releases are followed through one more swing before choosing. 0 = none. */
  follow: number;
  /** Worth of having a ring ahead, next to the gain of the swing itself. Careful pilots want one more. */
  link: number;
}

/** From plain to daring. */
export const SKILLS = {
  plain: { reels: [0], grid: 0.05, miss: 0.12, follow: 0, link: 1.5 },
  steady: { reels: [0], grid: 0.05, miss: 0.06, follow: 0, link: 1 },
  daring: { reels: [0, 1, -0.5], grid: 0.05, miss: 0, follow: 2, link: 1 },
} as const satisfies Record<string, Skill>;
export type SkillName = keyof typeof SKILLS;

const TUNING = {
  /** Free flight looked ahead for the next ring, s of sim time. */
  ahead: 3,
  maxSeconds: 120,
  /** After this long, s of sim time, it grabs nothing more and flies out. A good chain could go on forever. */
  patience: 60,
  /** Worth of reaching a new ring, in units of par. One that was used before is worth a part of that. */
  ring: 1,
  again: 0.1,
  /** Costs, in units of par. */
  hit: 1.5,
  lost: 20,
  /** Value lost per second without a line, so that short hops win. */
  wait: 0.05,
  /** Step of the look-ahead of the second swing, relative to the skill's own. */
  coarse: 2,
};

const inputOf = (anchor: boolean, reel = 0): TransitInput => ({
  anchor,
  steer: 0,
  boost: false,
  reel,
});
const COAST = inputOf(false);
const HOLD = inputOf(true);

/** The clock runs faster as the ship does: sim seconds per real second. */
export function paceOf(w: number, tethered: boolean, balance: BalanceConfig): number {
  const { paceTransit, paceGammaExp, paceMax } = balance.run;
  // The feel pass slows the clock during a hold. Counted once the contracts have it.
  const { paceHold } = balance.run as { paceHold?: number };
  const pace = Math.min(paceMax, paceTransit * exp(paceGammaExp * log(cosh(w))));
  return tethered && paceHold !== undefined ? Math.min(pace, paceHold) : pace;
}

export interface Swing {
  body: number;
  /** Sim time of the grab and of the release. */
  from: number;
  to: number;
  /** What it added to the medal measure. */
  earned: number;
}

export interface Flight {
  end: TransitState;
  swings: Swing[];
  realSeconds: number;
  /** Real seconds of each stretch without a line: before the first grab, between swings, after the last. */
  free: number[];
  /** First grab in sim and real seconds. Infinite when there was none. */
  firstGrab: { sim: number; real: number };
}

const tethered = (s: TransitState): boolean => s.mode === ShipMode.Tethered;

/** Free flight with the button held, except inside the ring that was just left. */
const flyOn = (s: TransitState): void => transitSim.step(s, s.sweepBody < 0 ? HOLD : COAST);

interface Plan {
  reel: number;
  /** Ticks to hold from the grab on. */
  ticks: number;
  value: number;
}

/**
 * A pilot whose timing is off by a little aims for the middle of a good moment, not for its edge: every
 * release counts with its neighbours up to `reach` places away.
 */
function steadyHand(plans: Plan[], reach: number): void {
  const exact = plans.map((p) => p.value);
  plans.forEach((p, i) => {
    let sum = 0;
    let n = 0;
    for (let k = Math.max(0, i - reach); k <= Math.min(plans.length - 1, i + reach); k++) {
      if (plans[k]!.reel !== p.reel) continue;
      sum += exact[k]!;
      n++;
    }
    p.value = sum / n;
  });
}

class Pilot {
  private readonly probe: TransitState;
  private readonly held: TransitState;
  private readonly far: TransitState;
  private readonly visited = new Set<number>();

  constructor(
    s: TransitState,
    private readonly skill: Skill,
    private readonly par: number,
  ) {
    this.probe = transitSim.clone(s);
    this.held = transitSim.clone(s);
    this.far = transitSim.clone(s);
  }

  /** Worth of letting go now, in units of par. Leaves `s` at the next grab, if there is one. */
  private worthOfRelease(s: TransitState, body: number, before: number, damage: number): number {
    const t = TUNING;
    transitSim.step(s, COAST);
    const start = s.t;
    while (!tethered(s) && s.outcome === null && s.t - start < t.ahead) flyOn(s);
    let value = (s.dwEarned - before) / this.par;
    value -= t.hit * (s.damageTaken - damage) + t.wait * (s.t - start);
    if (s.outcome !== null && s.outcome !== 'exited' && s.outcome !== 'docked') value -= t.lost;
    if (tethered(s)) {
      const seen = s.tBody === body || this.visited.has(s.tBody);
      value += this.skill.link * t.ring * (seen ? t.again : 1);
    }
    return value;
  }

  /** All releases of the hold that `s` has just begun, best first. */
  private releases(s: TransitState, held: TransitState, grid: number, reels: readonly number[]) {
    const every = Math.max(1, Math.round(grid / DT));
    const plans: Plan[] = [];
    const { probe } = this;
    const body = s.tBody;
    for (const reel of reels) {
      const input = inputOf(true, reel);
      transitSim.copyInto(held, s);
      for (let ticks = 0; tethered(held) && held.tBody === body; ticks++) {
        // A hit while holding: letting go later is no better.
        if (held.damageTaken > s.damageTaken) break;
        if (ticks > 0 && ticks % every === 0) {
          transitSim.copyInto(probe, held);
          const value = this.worthOfRelease(probe, body, s.dwEarned, s.damageTaken);
          plans.push({ reel, ticks, value });
        }
        transitSim.step(held, input);
      }
    }
    if (this.skill.miss > 0) steadyHand(plans, Math.round(this.skill.miss / grid));
    return plans.sort((a, b) => b.value - a.value || a.ticks - b.ticks);
  }

  /** Chooses how to fly the hold that has just begun. */
  plan(s: TransitState): Plan {
    const { skill, held, far } = this;
    const nothing: Plan = { reel: 0, ticks: 1, value: 0 };
    const plans = this.releases(s, held, skill.grid, skill.reels);
    this.visited.add(s.tBody);
    let best = plans[0] ?? nothing;
    if (skill.follow === 0) return best;
    let most = Number.NEGATIVE_INFINITY;
    const kept: Plan[] = [];
    // Releases that differ by a moment lead to the same place: spread the choice.
    for (const p of plans) {
      if (kept.length >= skill.follow) break;
      const close = (q: Plan) => q.reel === p.reel && Math.abs(q.ticks - p.ticks) * DT < 0.15;
      if (!kept.some(close)) kept.push(p);
    }
    // Nothing to choose from: looking further would only cost time.
    if (kept.length < 2) return best;
    for (const p of kept) {
      transitSim.copyInto(far, s);
      const input = inputOf(true, p.reel);
      for (let i = 0; i < p.ticks; i++) transitSim.step(far, input);
      const value = this.worthOfRelease(far, s.tBody, s.dwEarned, s.damageTaken);
      const next = tethered(far)
        ? (this.releases(far, held, skill.grid * TUNING.coarse, [0])[0]?.value ?? 0)
        : 0;
      if (value + next > most) {
        most = value + next;
        best = p;
      }
    }
    return best;
  }
}

export interface FlightOptions {
  skill?: SkillName | Skill;
  /** Rapidity that counts as par: dwPar x boostFactor. */
  par: number;
  balance?: BalanceConfig;
}

/** Holds the button from the start, takes every ring on the way and lets go where it leads on best. */
export function flyChain(spec: SystemSpec, lane: number, w: number, o: FlightOptions): Flight {
  const balance = o.balance ?? DEFAULT_BALANCE;
  const { ship, run } = balance;
  const s = transitSim.create(spec, { lane, w }, ship, { ...run.start }, balance);
  const skill = typeof o.skill === 'object' ? o.skill : SKILLS[o.skill ?? 'steady'];
  const pilot = new Pilot(s, skill, Math.max(o.par, 1e-3));
  const rng = makeRng(lane);
  const swings: Swing[] = [];
  const free: number[] = [];
  const firstGrab = { sim: Number.POSITIVE_INFINITY, real: Number.POSITIVE_INFINITY };
  let real = 0;
  let loose = 0;
  const pass = (fly: () => void) => {
    const { t } = s;
    fly();
    const spent = (s.t - t) / paceOf(s.w, tethered(s), balance);
    real += spent;
    if (tethered(s)) loose = 0;
    else loose += spent;
  };
  while (s.outcome === null && s.t < TUNING.maxSeconds) {
    if (!tethered(s) && s.t >= TUNING.patience) {
      pass(() => transitSim.step(s, COAST));
      continue;
    }
    if (!tethered(s)) {
      const before = loose;
      pass(() => flyOn(s));
      if (!tethered(s)) continue;
      free.push(before);
      if (swings.length === 0) Object.assign(firstGrab, { sim: s.t, real });
    }
    const swing: Swing = { body: s.tBody, from: s.t, to: s.t, earned: -s.dwEarned };
    const plan = pilot.plan(s);
    const late = Math.round((skill.miss * rng.range(-1, 1)) / DT);
    const input = inputOf(true, plan.reel);
    for (let i = Math.max(1, plan.ticks + late); i > 0 && tethered(s); i--) {
      pass(() => transitSim.step(s, input));
    }
    if (s.outcome === null) pass(() => transitSim.step(s, COAST));
    swing.to = s.t;
    swing.earned += s.dwEarned;
    swings.push(swing);
  }
  free.push(loose);
  return { end: s, swings, realSeconds: real, free, firstGrab };
}

export type Medal = 'none' | 'bronze' | 'silver' | 'gold';

export interface PlayReport {
  /** First grab, in sim seconds and in real ones. */
  firstGrab: { sim: number; real: number };
  swings: number;
  /** Different bodies swung around. */
  bodies: number;
  /** Longest real time without a line up to the last swing. */
  quiet: number;
  /** Real time from the last release to the rim. */
  exitFlight: number;
  realSeconds: number;
  simSeconds: number;
  dwEarned: number;
  /** `dwEarned` in units of par, which the medals are measured in. */
  score: number;
  medal: Medal;
  /** Rapidity on leaving minus rapidity on entry. */
  gain: number;
  damage: number;
  outcome: TransitOutcome | 'timeout';
}

/** Flies one lane of a stage, at par speed unless told otherwise, and sums up how it played. */
export function playReport(
  spec: SystemSpec,
  p: GenParams,
  lane: number,
  { skill = 'steady', w = parEntryW(p) }: { skill?: SkillName | Skill; w?: number } = {},
): PlayReport {
  const { balance } = p;
  const par = p.dwPar * p.node.boostFactor;
  const { end, swings, realSeconds, free, firstGrab } = flyChain(spec, lane, w, {
    skill,
    par,
    balance,
  });
  const score = par > 0 ? end.dwEarned / par : 0;
  const { bronze, silver, gold } = balance.medals;
  const medal: Medal =
    score >= gold ? 'gold' : score >= silver ? 'silver' : score >= bronze ? 'bronze' : 'none';
  return {
    firstGrab,
    swings: swings.length,
    bodies: new Set(swings.map((k) => k.body)).size,
    quiet: Math.max(0, ...free.slice(0, -1)),
    exitFlight: free.at(-1) ?? 0,
    realSeconds,
    simSeconds: end.t,
    dwEarned: end.dwEarned,
    score,
    medal,
    gain: end.w - w,
    damage: end.damageTaken,
    outcome: end.outcome ?? 'timeout',
  };
}
