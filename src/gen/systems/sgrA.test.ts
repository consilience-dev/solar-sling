import { describe, expect, it } from 'vitest';
import { DEFAULT_BALANCE as B } from '@/contracts/balance';
import type { SystemSpec } from '@/contracts/system';
import type { TransitInput, TransitState } from '@/contracts/transit';
import { ShipMode } from '@/contracts/transit';
import { C_SU, DT } from '@/contracts/units';
import { atan2, atanh, cos, cosh, hypot, PI, pow, sin, sinh } from '@/core';
import { applyTransitResult, beginTransit, createRun } from '@/sim/run';
import { config, FED, B as HUNGRY, makeMap } from '@/sim/run/test-fixtures';
import { transitSim } from '@/sim/transit';
import { generateSystem } from './index';
import { maxBeta, radialExtent } from './rails';
import { createBrakePolicy, DINER, HOLE, REFERENCE_PLANS, referenceTracks } from './sgrA-brake';
import { SAMPLE_CONTEXT, sampleNode } from './testing';

const SEEDS = 200;
const LANES = [0, 1, 2];
const LANE_NAMES = ['port', 'centre', 'starboard'];
/** Arrival rapidities the item brief asks for. */
const ARRIVALS = [1.2, 2, 2.6, 3, 3.3];
/** Those, a very slow ship and the fastest one the game allows. */
const DOCKS_FROM = [0.6, ...ARRIVALS, B.run.maxW];
const STAGE_SECONDS = 75;
/** Longest swing the finale asks for, a turn and a half. Ships may hold on for longer. */
const BRAKE_SWEEP = 3 * PI;
/** Docking this fast earns the finale's second star. It has to be possible from every fast arrival. */
const STAR_SECONDS = 60;
const FAST = 2.6;

const finale = (seed: number): SystemSpec =>
  generateSystem(sampleNode('sgrA', seed, 1), SAMPLE_CONTEXT);
const finales = Array.from({ length: SEEDS }, (_, seed) => finale(seed));

const enter = (spec: SystemSpec, lane: number, w: number, fuel = B.run.start.fuel): TransitState =>
  transitSim.create(spec, { lane, w }, B.ship, { ...B.run.start, fuel }, B);

/** Runs the sim and reports the closest approach to the hole and the peak heat. */
function fly(
  s: TransitState,
  seconds: number,
  act: (s: TransitState, out: TransitInput) => void = () => {},
) {
  const input: TransitInput = { anchor: false, steer: 0, boost: false };
  const seen = { nearest: Infinity, farthest: 0, heat: 0 };
  for (let left = seconds / DT; left > 0 && s.outcome === null; left--) {
    act(s, input);
    transitSim.step(s, input);
    const d = hypot(s.x, s.y);
    seen.nearest = Math.min(seen.nearest, d);
    seen.farthest = Math.max(seen.farthest, d);
    seen.heat = Math.max(seen.heat, s.heat);
  }
  return seen;
}

/** Only the hole and the diner, with the pickups. */
const noStars = (): SystemSpec => ({
  ...finales[0]!,
  bodies: finales[0]!.bodies.slice(0, DINER + 1),
});
/** Without pickups too, for measuring what the hole does. */
const starless = (): SystemSpec => ({ ...noStars(), pickups: [] });

/** Puts a free ship at a polar position around the hole, flying at `heading` (rad from +x). */
function placed(r: number, angle: number, heading: number, w: number): TransitState {
  const s = enter(starless(), 1, w);
  s.x = r * cos(angle);
  s.y = r * sin(angle);
  s.px = sinh(w) * cos(heading);
  s.py = sinh(w) * sin(heading);
  s.bearing = atan2(s.px, s.py);
  return s;
}

describe('layout', () => {
  it('keeps the hole, the flow, the diner, the lanes and the goal the same in every run', () => {
    const fixed = (s: SystemSpec) => {
      const [hole, diner] = [s.bodies[HOLE]!, s.bodies[DINER]!];
      return {
        hole: [hole.radius, hole.anchor, hole.spin, hole.decay, hole.heat, hole.orbit],
        diner: [diner.orbit, diner.anchor, diner.visual.type === 'station' && diner.visual.style],
        fields: s.fields,
        lanes: s.entryLanes,
        dock: s.dock,
        radius: s.radius,
        exits: s.exitBearings,
      };
    };
    for (const spec of finales) expect(fixed(spec)).toEqual(fixed(finales[0]!));
    expect(finales[0]!.exitBearings).toEqual([]);
    expect(finales[0]!.dock).toEqual({
      body: DINER,
      radius: 30,
      maxRelBeta: 0.25,
      holdSeconds: 1.5,
    });
  });

  it('sends 4 to 6 fast blue stars past the hole, both ways round, on different orbits each run', () => {
    for (const spec of finales) {
      const stars = spec.bodies.slice(DINER + 1);
      expect(stars.length).toBeGreaterThanOrEqual(4);
      expect(stars.length).toBeLessThanOrEqual(6);
      expect(new Set(stars.map((b) => b.orbit!.dir))).toEqual(new Set([1, -1]));
      for (const star of stars) {
        const { lo } = radialExtent(spec.bodies, star.id);
        expect(lo).toBeGreaterThanOrEqual(200);
        expect(lo).toBeLessThanOrEqual(300);
        expect(maxBeta(spec.bodies, star.id)).toBeGreaterThan(0.35);
        expect(maxBeta(spec.bodies, star.id)).toBeLessThanOrEqual(0.5);
      }
    }
    const orbits = finales.map((s) =>
      JSON.stringify(s.bodies.slice(DINER + 1).map((b) => b.orbit)),
    );
    expect(new Set(orbits).size).toBe(SEEDS);
  });

  it('repeats exactly after one diner orbit, so checking one orbit covers all of them', () => {
    const { bodies } = finales[0]!;
    const repeat = bodies[DINER]!.orbit!.period;
    for (const b of bodies.slice(DINER + 1)) expect(repeat / b.orbit!.period).toBeCloseTo(2, 12);
  });
});

describe('what the hole does', () => {
  /** Holds the line at `radius` for a second, against the spin or with it. */
  const holdFor = (radius: number, heading: number) => {
    const s = placed(radius, 0, heading, 2.5);
    fly(s, 1, (_, out) => {
      out.anchor = true;
      out.reel = -B.transit.reelAuto / B.transit.reelK;
    });
    return { dw: s.tWRel - 2.5, heat: s.heat };
  };

  it('brakes against the spin, harder and hotter the shorter the line, and speeds up with it', () => {
    const [cool, hot] = [holdFor(168, -PI / 2), holdFor(130, -PI / 2)];
    expect(cool.dw).toBeCloseTo(-0.18, 1);
    expect(cool.heat).toBe(0);
    expect(hot.dw).toBeLessThan(1.5 * cool.dw);
    expect(hot.heat).toBeGreaterThan(0.08);
    expect(holdFor(130, PI / 2).dw).toBeCloseTo(-hot.dw, 2);
  });

  it('keeps a hands-off line out of the burning gas', () => {
    const s = placed(220, 0, -PI / 2, 3);
    const seen = fly(s, 6, (_, out) => {
      out.anchor = true;
    });
    expect(s.tRadius).toBeLessThan(175);
    expect(seen.heat).toBe(0);
  });

  it('takes 0.5 of rapidity and 60% heat for the deepest safe pass through the flow', () => {
    const s = placed(640, -PI / 2 - 0.157, PI / 2, 3);
    const seen = fly(s, 25);
    expect(s.outcome).toBe('exited');
    expect(seen.nearest).toBeGreaterThan(96);
    expect(seen.nearest).toBeLessThan(103);
    expect(3 - s.w).toBeGreaterThan(0.42);
    expect(3 - s.w).toBeLessThan(0.58);
    expect(seen.heat).toBeGreaterThan(0.5);
    expect(seen.heat).toBeLessThan(0.7);
  });

  it('keeps a slow ship and lets a fast one go', () => {
    const slow = placed(265, 0, -PI / 2, atanh(0.2));
    expect(fly(slow, 60).farthest).toBeLessThan(420);
    const fast = placed(265, 0, -PI / 2, atanh(0.5));
    fly(fast, 60);
    expect(fast.outcome).toBe('exited');
  });
});

describe('doing nothing', () => {
  it('passes the hole at least 40 su outside its anchor minimum and leaves unharmed, on every lane', {
    timeout: 30_000,
  }, () => {
    const min = finales[0]!.bodies[HOLE]!.anchor!.minRadius;
    for (const spec of finales.slice(0, 8)) {
      for (const w of ARRIVALS) {
        for (const lane of LANES) {
          const s = enter(spec, lane, w);
          expect(Math.abs(spec.entryLanes[lane]!.offset)).toBeGreaterThanOrEqual(min + 40);
          expect(fly(s, 60).nearest).toBeGreaterThanOrEqual(min + 40);
          expect([s.outcome, s.damageTaken]).toEqual(['exited', 0]);
        }
      }
    }
  });

  it('is safe even for a very slow ship on the port lane', () => {
    for (const spec of finales.slice(0, 20)) {
      const s = enter(spec, 0, 0.6);
      fly(s, 90);
      expect([s.outcome, s.damageTaken]).toEqual(['exited', 0]);
    }
  });
});

describe('braking budget', () => {
  /**
   * By hand, as rapidity shed at light speed: a turn and a half on a circle at 150 su, the stretch of flow
   * crossed on the way to it, and one sling against the motion of the fastest S-star.
   */
  it.each(ARRIVALS)('covers 1.3 times what a ship arriving at %s has to shed', (w) => {
    const spec = finales[0]!;
    const { spin, anchor } = spec.bodies[HOLE]!;
    const circle = 150;
    const depth = (spin!.zoneRadius - circle) / (spin!.zoneRadius - anchor!.minRadius);
    expect(B.ship.maxTetherAngle).toBeGreaterThanOrEqual(BRAKE_SWEEP);
    const sweepSeconds = (BRAKE_SWEEP * circle) / C_SU;
    const swing = spin!.rate * depth * sweepSeconds;

    const flow = spec.fields.find((f) => f.kind === 'drag')!;
    const aim = circle - 8;
    const chord = (r: number) => Math.sqrt(r * r - aim * aim);
    const flowSeconds = (chord(flow.outer) - chord(circle)) / C_SU;
    const pass = flow.k * flowSeconds;

    const sling = Math.max(
      ...spec.bodies.slice(DINER + 1).map((b) => atanh(maxBeta(spec.bodies, b.id))),
    );
    const needed = w - atanh(spec.dock!.maxRelBeta);
    expect(swing + pass + sling).toBeGreaterThanOrEqual(1.3 * needed);

    // And there is time for it: in from the rim, once round and a half, out to the diner at 0.25 c.
    const approach = (2 * spec.radius) / (C_SU * Math.tanh(w));
    const out = (420 - circle) / (0.25 * C_SU);
    expect(approach + sweepSeconds + out).toBeLessThan(STAGE_SECONDS);
  });
});

describe('the reference pilot', () => {
  const policy = createBrakePolicy();
  const dock = (spec: SystemSpec, lane: number, w: number, fuel?: number) => {
    const s = enter(spec, lane, w, fuel);
    policy.reset(s);
    const seen = fly(s, 2 * STAGE_SECONDS, policy.act);
    return { s, ...seen };
  };

  /**
   * The proof in two halves, because 200 seeds on every lane at every speed are 3,600 flights and take
   * minutes. `npx tsx tools/finale-report.ts` flies them all.
   */
  describe.each(DOCKS_FROM)('arriving at %s', (w) => {
    it.each(
      LANES.flatMap((lane) => [
        [lane, B.run.start.fuel],
        [lane, 0],
      ]),
    )('docks unharmed in time when no star is near, lane %s with %s fuel', (lane, fuel) => {
      const { s } = dock(noStars(), lane, w, fuel);
      expect([s.outcome, s.damageTaken]).toEqual(['docked', 0]);
      expect(s.t).toBeLessThan(w === 0.6 ? 40 : w >= FAST ? STAR_SECONDS : STAGE_SECONDS);
      // A slow ship needs a single swing around the hole. The other hold, if any, is the diner.
      if (w === 0.6) expect(s.tethers).toBeLessThanOrEqual(2);
    });
  });

  it('never has a star within reach of those lines, in 200 seeds', () => {
    const stride = 4;
    const at = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };
    const tracks = referenceTracks(noStars(), B, stride);
    expect(tracks.length).toBe(2 * 3 * REFERENCE_PLANS.length);
    for (const spec of finales) {
      for (const star of spec.bodies.slice(DINER + 1)) {
        const reach = Math.max(star.radius + 1, star.heat!.radius, star.anchor!.ringRadius);
        for (const track of tracks) {
          for (let i = 0; i < track.length; ) {
            const p = track[i]!;
            transitSim.bodyState(spec, star.id, p.t, at);
            const spare = hypot(at.x - p.x, at.y - p.y) - reach;
            if (spare <= 0) expect.fail(`seed ${spec.nodeId}: ${star.name} at ${p.t} s`);
            // Ship and star close in at less than 1.5 times light speed.
            i += Math.max(1, Math.floor(spare / (1.5 * C_SU * stride * DT)));
          }
        }
      }
    }
  });

  it('docks among the stars, each seed on another lane and speed, every other one with an empty tank', {
    timeout: 60_000,
  }, () => {
    const cases = ARRIVALS.flatMap((w) => LANES.map((lane) => [w, lane] as const));
    for (const [i, spec] of finales.slice(0, 60).entries()) {
      const [w, lane] = cases[i % cases.length]!;
      const { s } = dock(spec, lane, w, i % 2 === 0 ? 0 : B.run.start.fuel);
      expect([s.outcome, s.damageTaken], `seed ${i}, ${w}, lane ${lane}`).toEqual(['docked', 0]);
      expect(s.t).toBeLessThan(STAGE_SECONDS);
    }
  });

  it('finds its own way at speeds without a reference plan', { timeout: 60_000 }, () => {
    const cases = [
      [0.9, 1],
      [2.3, 2],
      [2.8, 0],
    ] as const;
    for (const [w, lane] of cases) {
      const { s } = dock(finales[5]!, lane, w);
      expect([s.outcome, s.damageTaken], `${LANE_NAMES[lane]} at ${w}`).toEqual(['docked', 0]);
    }
  });

  it.each([1.6, 1.7])(
    'has the fuel for the long turn from starboard with an empty tank, at %s',
    { timeout: 60_000 },
    (w) => {
      // Seeds 13 and 18 leave the fewest ways through at 1.7.
      for (const seed of [0, 13, 18]) {
        const { s } = dock(finales[seed]!, 2, w, 0);
        expect([s.outcome, s.damageTaken], `seed ${seed}`).toEqual(['docked', 0]);
      }
    },
  );

  it('leaves a way through at the speed limit even in the tightest layout', () => {
    // Without a reference plan for this speed, seed 55 had none from port.
    const { s } = dock(finales[55]!, 0, B.run.maxW);
    expect([s.outcome, s.damageTaken]).toEqual(['docked', 0]);
  });

  it('has a reference plan for every arrival speed that has to work', () => {
    expect(REFERENCE_PLANS.map((r) => r.w)).toEqual(DOCKS_FROM);
  });

  /** The player's clock, without the slow motion of ordinary swings. */
  const clock = (w: number) => {
    const { paceTransit, paceGammaExp, paceTransitMax = Infinity } = B.run;
    return Math.min(paceTransitMax, paceTransit * pow(cosh(w), paceGammaExp));
  };

  it.each([3, 3.3, B.run.maxW])(
    'brakes for 7.5 to 12 real seconds and reels in, arriving at %s',
    (w) => {
      for (const lane of LANES) {
        const s = enter(noStars(), lane, w);
        policy.reset(s);
        let seconds = 0;
        let shortest = Infinity;
        fly(s, STAGE_SECONDS, (now, out) => {
          policy.act(now, out);
          if (now.mode !== ShipMode.Tethered || now.tBody !== HOLE) return;
          seconds += DT / clock(now.w);
          shortest = Math.min(shortest, now.tRadius);
        });
        expect(seconds, LANE_NAMES[lane]).toBeGreaterThan(7.5);
        expect(seconds, LANE_NAMES[lane]).toBeLessThan(12);
        expect(shortest).toBeLessThan(140);
      }
    },
  );

  it('gives the same flight twice', () => {
    const flight = () => transitSim.hash(dock(finales[3]!, 2, 3).s);
    expect(flight()).toBe(flight());
  });
});

describe('flying past the diner', () => {
  it.each([
    ['off', FED],
    ['on', HUNGRY],
  ])('costs a tow and starts the stage again, with hunger %s', (hunger, balance) => {
    const map = makeMap();
    const last = map.layers.length - 1;
    const nodeId = map.layers[last]![0]!;
    const run = Object.assign(createRun(config(), balance), {
      phase: 'finale',
      nodeId,
      layer: last,
      targetNodeId: -1,
      w: 3,
    });
    const spec = { ...finales[0]!, nodeId };
    const s = enter(spec, beginTransit(run, spec, 1, balance).lane, 3);
    fly(s, 60);
    expect(s.outcome).toBe('exited');
    const { snacks, hull } = s.res;
    applyTransitResult(run, map, spec, transitSim.result(s), 0, balance);
    expect(run).toMatchObject({ status: 'active', phase: 'finale' });
    expect(run.res.hull).toBe(hull - 1);
    const rations = hunger === 'on' ? balance.hunger.towRations : 0;
    expect(run.res.snacks).toBeCloseTo(snacks - rations, 9);
    expect(run.w).toBeCloseTo(s.w, 9);
  });
});
