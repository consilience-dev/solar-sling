import {
  type ArchetypeId,
  type BodyState,
  type Resources,
  ShipMode,
  type SkillProfile,
  TICK_HZ,
  type TransitInput,
  type TransitPolicy,
  type TransitState,
} from '@/contracts';
import type { Rng } from '@/contracts/core-api';
import { hypot } from '@/core/dmath';
import { transitSim as sim } from '@/sim/transit';

const TUNING = {
  /** Ticks between the press times and between the release times that are compared. */
  pressStep: 18,
  maxPresses: 5,
  roughRelease: 24,
  fineRelease: 8,
  maxHold: 660,
  /** Seconds a player looks ahead: this much with perfect timing, less per ms of timing error. */
  foresight: 6,
  foresightPerMs: 0.032,
  /** Seconds of free flight used to rate an entry lane. */
  laneSeconds: 12,
  /** Ticks before looking again after deciding to let a body pass. */
  lookAgain: 40,
  /** Ticks between checks for a body in reach, and between looks at the course while there is none. */
  scanEvery: 6,
  steerEvery: 48,
  /** Lengths of full steering, in ticks, that are compared with flying straight. */
  steerTicks: [14, 28, 56],
  /** Rapidity that one unit of a resource is worth to the player. */
  worth: { fuel: 0.0015, snacks: 0.2, scrap: 0.002, exotic: 0.06, boost: 0.1, hull: 0.35 },
  lossCost: 10,
  bearingCost: 0.3,
  freeBearing: 0.4,
  dockBonus: 20,
  dockProgress: 4,
  /** In the finale everyone sees the diner: cost per su of the closest approach to it. */
  dockMiss: 0.02,
  /** Rapidity expected from meeting another body later on, per unit of its speed, first to third. */
  nextSwing: [1, 0.6, 0.4],
  meetEvery: 10,
  /** A swing has to beat flying on by this much. */
  worthIt: 0.01,
};

const KINDS = Object.keys(TUNING.worth) as Array<keyof Resources>;

interface Choice {
  /** Ticks from now until the press, and from the press until the release. */
  press: number;
  hold: number;
  score: number;
}

/**
 * Plays the slingshot by trying presses and releases one swing ahead, then carries the best one out with
 * the profile's timing error. Stands in for B1's `noisyPlayer`.
 */
export function createTransitPlayer(
  profile: SkillProfile,
  rng: Rng,
  archetype: ArchetypeId,
): TransitPolicy {
  const isFinale = archetype === 'sgrA';
  const shortening = isFinale ? 0 : TUNING.foresightPerMs * profile.timingSigmaMs;
  const horizon = Math.round(TICK_HZ * (TUNING.foresight - shortening));
  let trial!: TransitState;
  let held!: TransitState;
  let pressIn = -1;
  let releaseIn = -1;
  let wait = 0;
  let steerLeft = 0;
  let steerTo = 0;
  let courseIn = 0;
  const input: TransitInput = { anchor: false, steer: 0, boost: false };
  const body: BodyState = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };
  const slip = (): number => (rng.normal(0, profile.timingSigmaMs) * TICK_HZ) / 1000;

  /** Value of where `s` stands, compared with `from`. */
  function judge(s: TransitState, from: TransitState, docking: number): number {
    let score = isFinale ? 0 : s.w;
    for (const kind of KINDS) score += TUNING.worth[kind] * (s.res[kind] - from.res[kind]);
    score += TUNING.dockProgress * docking;
    if (s.outcome === 'docked') return score + TUNING.dockBonus;
    if (s.outcome !== null && s.outcome !== 'exited') return score - TUNING.lossCost;
    const turned = Math.abs(s.outcome === 'exited' ? s.exitBearing : s.bearing);
    return isFinale ? score : score - TUNING.bearingCost * Math.max(0, turned - TUNING.freeBearing);
  }

  /** Flies on without input. `last` is the body just left, which does not count as a next swing. */
  function coast(s: TransitState, from: TransitState, last: number, docking = 0): number {
    let best = docking;
    let promise = 0;
    let met = 0;
    let previous = last;
    let miss = isFinale ? s.spec.radius : 0;
    const goal = s.spec.dock;
    input.anchor = false;
    for (let i = 0; i < horizon && s.outcome === null; i++) {
      sim.step(s, input);
      best = Math.max(best, s.dockTimer);
      if (isFinale && goal && i % TUNING.meetEvery === 0) {
        sim.bodyState(s.spec, goal.body, s.t, body);
        miss = Math.min(miss, hypot(s.x - body.x, s.y - body.y));
      }
      if (i % TUNING.meetEvery !== 0 || met >= TUNING.nextSwing.length) continue;
      const next = bodyInReach(s, previous);
      if (next < 0) continue;
      promise += TUNING.nextSwing[met++]! * hypot(body.vx, body.vy);
      previous = next;
    }
    const outlook = isFinale ? -TUNING.dockMiss * miss : promise;
    return judge(s, from, best) + outlook;
  }

  /** Every release worth comparing for an anchor thrown on the next tick of `s`. */
  function releases(
    s: TransitState,
    from: TransitState,
    press: number,
    every: number,
    out: Choice[],
  ): boolean {
    sim.copyInto(held, s);
    let docking = held.dockTimer;
    for (let hold = 1; hold <= TUNING.maxHold; hold++) {
      input.anchor = true;
      sim.step(held, input);
      docking = Math.max(docking, held.dockTimer);
      if (held.outcome !== null) {
        out.push({ press, hold: TUNING.maxHold, score: judge(held, from, docking) });
        return true;
      }
      if (held.mode !== ShipMode.Tethered) return hold > 1;
      if (hold % every !== 0) continue;
      sim.copyInto(trial, held);
      out.push({ press, hold, score: coast(trial, from, held.tBody, docking) });
    }
    return true;
  }

  const bestOf = (choices: readonly Choice[]): Choice =>
    choices.reduce((a, b) => (b.score > a.score ? b : a));

  /** First body other than `except` whose anchor ring holds the ship, or -1. Leaves its state in `body`. */
  function bodyInReach(s: TransitState, except: number): number {
    for (const { id, anchor } of s.spec.bodies) {
      if (!anchor || id === except) continue;
      sim.bodyState(s.spec, id, s.t, body);
      if (hypot(s.x - body.x, s.y - body.y) <= anchor.ringRadius * s.stats.anchorRingMul) return id;
    }
    return -1;
  }

  function plan(s: TransitState): void {
    const choices: Choice[] = [];
    const ahead = sim.clone(s);
    for (let k = 0; k < TUNING.maxPresses && ahead.outcome === null; k++) {
      if (!releases(ahead, s, k * TUNING.pressStep, TUNING.roughRelease, choices) && k > 0) break;
      input.anchor = false;
      for (let i = 0; i < TUNING.pressStep; i++) sim.step(ahead, input);
    }
    sim.copyInto(trial, s);
    const pass = coast(trial, s, -1);
    const good = choices.filter((c) => c.score > pass + TUNING.worthIt);
    if (good.length === 0) {
      wait = TUNING.lookAgain;
      return;
    }
    const pick = rng.chance(profile.blunderRate) ? rng.pick(good) : bestOf(good);
    pressIn = Math.max(0, Math.round(pick.press + slip()));
  }

  /** With nothing in reach, turns toward a line that meets a body, if that beats flying straight. */
  function planCourse(s: TransitState): void {
    const flown = (steer: number, ticks: number): number => {
      sim.copyInto(trial, s);
      input.anchor = false;
      input.steer = steer;
      for (let i = 0; i < ticks; i++) sim.step(trial, input);
      input.steer = 0;
      return coast(trial, s, -1);
    };
    let best = flown(0, 0) + TUNING.worthIt;
    for (const ticks of TUNING.steerTicks) {
      for (const side of [-1, 1]) {
        const score = flown(side, ticks);
        if (score <= best) continue;
        best = score;
        steerTo = side;
        steerLeft = Math.max(1, Math.round(ticks + slip()));
      }
    }
  }

  return {
    reset(s) {
      trial = sim.clone(s);
      held = sim.clone(s);
      pressIn = -1;
      releaseIn = -1;
      wait = 0;
      steerLeft = 0;
      courseIn = 0;
    },
    act(s, out) {
      out.anchor = false;
      out.steer = 0;
      out.boost = false;
      if (s.mode === ShipMode.Tethered) {
        if (releaseIn < 0) {
          // The anchor has just caught: aim for the best release from here.
          const choices: Choice[] = [];
          releases(s, s, 0, TUNING.fineRelease, choices);
          const pick = choices.length === 0 ? null : bestOf(choices);
          const missed = pick && rng.chance(profile.blunderRate) ? rng.pick(choices) : pick;
          releaseIn = missed ? Math.max(1, Math.round(missed.hold + slip())) : 1;
        }
        out.anchor = releaseIn-- > 0;
        return;
      }
      releaseIn = -1;
      if (pressIn >= 0) {
        out.anchor = pressIn-- === 0;
        if (out.anchor) out.boost = !isFinale && s.res.boost >= 1;
        return;
      }
      if (steerLeft > 0) {
        steerLeft--;
        out.steer = steerTo;
        return;
      }
      if (wait-- > 0 || s.cooldown > 0 || s.stun > 0 || s.anchorWasDown) return;
      if (bodyInReach(s, -1) >= 0) plan(s);
      else {
        wait = TUNING.scanEvery;
        courseIn -= TUNING.scanEvery;
        if (courseIn <= 0) {
          courseIn = TUNING.steerEvery;
          if (!rng.chance(profile.blunderRate)) planCourse(s);
        }
      }
      if (pressIn === 0) {
        pressIn = -1;
        out.anchor = true;
        out.boost = !isFinale && s.res.boost >= 1;
      }
    },
  };
}

/** Rates the entry lanes by flying each without input and by the first swing it offers. */
export function rateLane(s: TransitState): number {
  const copy = sim.clone(s);
  const idle = { anchor: false, steer: 0, boost: false };
  let swings = 0;
  while (copy.outcome === null && copy.t < TUNING.laneSeconds) {
    if (copy.tick % TUNING.pressStep === 0) {
      for (const { id, anchor } of copy.spec.bodies) {
        if (!anchor) continue;
        const b = sim.bodyState(copy.spec, id, copy.t, { x: 0, y: 0, vx: 0, vy: 0, radius: 0 });
        const distance = Math.sqrt(
          (copy.x - b.x) * (copy.x - b.x) + (copy.y - b.y) * (copy.y - b.y),
        );
        if (distance < anchor.ringRadius) swings += Math.sqrt(b.vx * b.vx + b.vy * b.vy);
      }
    }
    sim.step(copy, idle);
  }
  const lost = copy.outcome !== null && copy.outcome !== 'exited' && copy.outcome !== 'docked';
  return swings - (lost ? TUNING.lossCost : copy.damageTaken);
}
