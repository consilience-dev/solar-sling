/** Generated stages flown in the real Transit sim. */
import { describe, expect, it } from 'vitest';
import { type BalanceConfig, DEFAULT_BALANCE } from '@/contracts/balance';
import { ARCHETYPE_IDS } from '@/contracts/galaxy';
import type { SystemSpec } from '@/contracts/system';
import { ShipMode, type TransitState } from '@/contracts/transit';
import { DT } from '@/contracts/units';
import { atanh, hypot, makeRng } from '@/core';
import { transitSim } from '@/sim/transit';
import { entryRapidities, laneIsClear, passThroughLane } from './checks';
import { ARCHETYPES, generateSystem, homeSystem, systemProblems } from './index';
import { parEntryW } from './kit';
import { maxBeta } from './rails';
import { SAMPLE_CONTEXT, sampleNode, sampleParams } from './testing';

const MAX_TICKS = 40_000;
/** Hundreds of whole flights take seconds when other test files share the CPU. */
const FLIGHTS_TIMEOUT_MS = 30_000;

/** Flies a lane, holding the anchor whenever `hold` says so. */
function fly(
  spec: SystemSpec,
  lane: number,
  w: number,
  hold: (t: number) => boolean,
  until: (s: TransitState) => boolean = () => false,
): TransitState {
  const { ship, run } = DEFAULT_BALANCE;
  const s = transitSim.create(spec, { lane, w }, ship, { ...run.start }, DEFAULT_BALANCE);
  for (let i = 0; i < MAX_TICKS && !s.outcome && !until(s); i++) {
    transitSim.step(s, { anchor: hold(s.t), steer: 0, boost: false });
  }
  return s;
}

// The finale is only ever played at the end of a run, and a ship drifting in at the speeds of an early
// stage falls into the hole. sgrA.test.ts flies its lanes at the speeds it is reached with.
const WITH_SAFE_LANE = ARCHETYPE_IDS.filter((id) => !ARCHETYPES[id].checks?.noPassThrough);

describe('the lane that checks.ts calls safe', () => {
  it.each(WITH_SAFE_LANE)('%s: crosses unharmed in the sim', (id) => {
    for (let seed = 0; seed < 4; seed++) {
      const node = sampleNode(id, seed, seed / 3);
      const spec = generateSystem(node, SAMPLE_CONTEXT);
      const lane = passThroughLane(spec, sampleParams(node));
      expect(lane).toBeGreaterThanOrEqual(0);
      const speeds = entryRapidities(sampleParams(node));
      for (const w of [speeds[0]!, speeds[2]!, speeds[4]!]) {
        const s = fly(spec, lane, w, () => false);
        // Drifting slowly past a kiosk or the diner docks by itself.
        expect(s.outcome, `seed ${seed}, w ${w}`).toMatch(spec.dock ? /exited|docked/ : /exited/);
        expect(s.damageTaken, `seed ${seed}, w ${w}`).toBe(0);
      }
    }
  });
});

describe('laneIsClear with shells', () => {
  it(
    'knows that a front shoves the ship off its line',
    () => {
      for (let seed = 0; seed < 40; seed++) {
        const node = sampleNode('supernovaRemnant', seed, (seed % 4) / 3);
        const spec = { ...generateSystem(node, SAMPLE_CONTEXT), pickups: [] };
        const p = sampleParams(node);
        const lane = passThroughLane(spec, p);
        for (const w of entryRapidities(p)) {
          expect(fly(spec, lane, w, () => false).damageTaken, `seed ${seed}, w ${w}`).toBe(0);
        }
      }
    },
    FLIGHTS_TIMEOUT_MS,
  );
});

describe('laneIsClear in force fields', () => {
  it(
    'follows a path bent by wind closely enough to never call a hit safe',
    () => {
      let safe = 0;
      for (let seed = 0; seed < 25; seed++) {
        const spec = generateSystem(sampleNode('sunlike', seed), SAMPLE_CONTEXT);
        spec.fields = [{ kind: 'wind', body: 0, strength: 0.03, radius: 0.9 * spec.radius }];
        for (const w of [0.12, 0.16, 0.2, 0.3]) {
          for (const lane of [0, 1, 2]) {
            if (!laneIsClear(spec, lane, w)) continue;
            safe++;
            const s = fly(spec, lane, w, () => false);
            expect([s.outcome, s.damageTaken], `seed ${seed}, lane ${lane}, w ${w}`).toEqual([
              'exited',
              0,
            ]);
          }
        }
      }
      expect(safe).toBeGreaterThan(50);
    },
    FLIGHTS_TIMEOUT_MS,
  );

  it('lets drag slow a ship to the least speed the sim allows, and no further', () => {
    const spec = generateSystem(sampleNode('sunlike', 1), SAMPLE_CONTEXT);
    spec.bodies = [spec.bodies[0]!];
    spec.pickups = [];
    spec.fields = [{ kind: 'drag', body: 0, inner: 0, outer: spec.radius, k: 0.2 }];
    expect(fly(spec, 0, 0.3, () => false).outcome).toBe('exited');
    expect(laneIsClear(spec, 0, 0.3)).toBe(true);
  });
});

describe('outpost', () => {
  it('docks a ship that just holds the anchor, after passing some fuel', () => {
    for (let seed = 0; seed < 30; seed++) {
      const node = sampleNode('outpost', seed, (seed % 4) / 3);
      const spec = generateSystem(node, SAMPLE_CONTEXT);
      const kiosk = spec.bodies[spec.dock!.body]!;
      // The kiosk sits just outside one of the outer lanes when a ship at par gets there.
      const lanes = [0, 2].map((lane) =>
        fly(spec, lane, parEntryW(sampleParams(node)), () => true),
      );
      const docked = lanes.filter((s) => s.outcome === 'docked');
      expect(docked, `seed ${seed} (${kiosk.name})`).toHaveLength(1);
      expect(docked[0]!.damageTaken).toBe(0);
      expect(docked[0]!.collected.fuel).toBeGreaterThan(5);
    }
  });

  it('almost always gets a valid layout at the first try, with 9 to 14 bodies to swing around', () => {
    const count = 60;
    for (const tier of [0, 0.5, 1]) {
      let valid = 0;
      for (let seed = 0; seed < count; seed++) {
        const p = sampleParams(sampleNode('outpost', seed, tier));
        const spec = ARCHETYPES.outpost.generate(makeRng(seed), p);
        if (systemProblems(spec, p).length > 0) continue;
        const pegs = spec.bodies.filter((b) => b.anchor).length;
        if (pegs >= 9 && pegs <= 14) valid++;
      }
      expect(valid / count, `tier ${tier}`).toBeGreaterThanOrEqual(0.97);
    }
  });

  it('has fuel to pick up within three seconds on the lane of the kiosk', () => {
    for (let seed = 0; seed < 30; seed++) {
      const node = sampleNode('outpost', seed, (seed % 4) / 3);
      const spec = generateSystem(node, SAMPLE_CONTEXT);
      const w = parEntryW(sampleParams(node));
      const s = fly(
        spec,
        0,
        w,
        () => false,
        (now) => now.collected.fuel > 0,
      );
      expect(s.collected.fuel, `seed ${seed}`).toBeGreaterThan(0);
      expect(s.t, `seed ${seed}`).toBeLessThan(3);
    }
  });
});

describe('the centre lane', () => {
  const idle = (spec: SystemSpec, w: number) => fly(spec, 1, w, () => false);

  it.each(['sunlike', 'redDwarf', 'hotJupiter', 'brownDwarf', 'outpost'] as const)(
    '%s: passes beside the star and its heat',
    (id) => {
      let hurt = 0;
      const count = 40;
      for (let seed = 0; seed < count; seed++) {
        const node = sampleNode(id, seed, (seed % 5) / 4);
        const spec = generateSystem(node, SAMPLE_CONTEXT);
        const star = spec.bodies[0]!;
        const heat = star.heat?.radius ?? star.radius;
        expect(Math.abs(spec.entryLanes[1]!.offset)).toBeGreaterThan(heat);
        if (idle(spec, parEntryW(sampleParams(node))).damageTaken > 0) hurt++;
      }
      // Planets and flares may still come by.
      expect(hurt / count).toBeLessThan(0.25);
    },
  );

  it('binary: never destroys a ship that does nothing', () => {
    for (let seed = 0; seed < 40; seed++) {
      const node = sampleNode('binary', seed, (seed % 5) / 4);
      const spec = generateSystem(node, SAMPLE_CONTEXT);
      expect(idle(spec, parEntryW(sampleParams(node))).outcome, `seed ${seed}`).toBe('exited');
    }
  });

  it('home: leads an idle ship through the rings of the two bodies of the lesson, in order', () => {
    const spec = homeSystem({ ...sampleNode('sunlike', 1, 0), layer: 0 }, SAMPLE_CONTEXT);
    const at = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };
    const crossed: number[] = [];
    fly(
      spec,
      1,
      DEFAULT_BALANCE.run.startW,
      () => false,
      (s) => {
        for (const b of spec.bodies) {
          if (!b.anchor || crossed.includes(b.id)) continue;
          transitSim.bodyState(spec, b.id, s.t, at);
          if (hypot(at.x - s.x, at.y - s.y) < b.anchor.ringRadius) crossed.push(b.id);
        }
        return false;
      },
    );
    expect(crossed.slice(0, 2)).toEqual([6, 3]);
  });

  it('home: is safe at the start speed and around it', () => {
    const spec = homeSystem({ ...sampleNode('sunlike', 1, 0), layer: 0 }, SAMPLE_CONTEXT);
    for (const off of [-0.05, 0, 0.05]) {
      const s = idle(spec, DEFAULT_BALANCE.run.startW + off);
      expect([s.outcome, s.damageTaken]).toEqual(['exited', 0]);
    }
  });
});

describe('homeSystem', () => {
  const spec = homeSystem({ ...sampleNode('sunlike', 1, 0), layer: 0 }, SAMPLE_CONTEXT);
  const { startW } = DEFAULT_BALANCE.run;
  /** The lesson: the gate of the centre lane, then the body with the widest ring. */
  const FIRST = 6;
  const SECOND = 3;
  const COMBO = 5;

  /**
   * The reel of feel pass 1. Its wind-up of 0.6 is meant per rapidity of the body. A sim that still
   * takes `windK` as a flat gain gets what that comes to on the slowest body here.
   */
  const reelBalance = (): BalanceConfig => {
    const { transit, ship } = DEFAULT_BALANCE;
    const flat = transit.windK < 0.5;
    const slowest = Math.min(
      ...spec.bodies.filter((b) => b.orbit).map((b) => atanh(maxBeta(spec.bodies, b.id))),
    );
    const windK = flat ? 0.6 * slowest : 0.6;
    return {
      ...DEFAULT_BALANCE,
      transit: { ...transit, reelAuto: 0.6, reelK: 0.9, windK },
      ship: { ...ship, maxTetherAngle: 7 * Math.PI },
    };
  };

  const enter = (balance: BalanceConfig, lane = 1) =>
    transitSim.create(spec, { lane, w: startW }, balance.ship, { ...balance.run.start }, balance);
  const tick = (s: TransitState, anchor: boolean, reel = 0) =>
    transitSim.step(s, { anchor, steer: 0, boost: false, reel });
  /** Holds the button until something is caught. Presses again only outside the ring it just left. */
  const flyToNext = (s: TransitState) => {
    while (!s.outcome && s.mode !== ShipMode.Tethered) tick(s, s.sweepBody < 0);
  };
  const atFirst = (balance: BalanceConfig) => {
    const s = enter(balance);
    flyToNext(s);
    return s;
  };

  describe.each([
    ['the numbers in the contracts', DEFAULT_BALANCE],
    ['the reel of feel pass 1', reelBalance()],
  ] as const)('with %s', (name, balance) => {
    it('gives every lane something to grab within 3 s, the centre lane its gate', () => {
      for (const lane of [0, 1, 2]) {
        const s = enter(balance, lane);
        flyToNext(s);
        expect(s.mode, `lane ${lane}`).toBe(ShipMode.Tethered);
        expect(s.t, `lane ${lane}`).toBeLessThan(3);
        if (lane === 1) expect(s.tBody).toBe(FIRST);
      }
    });

    it('forgives a first-time player: the first half second of the swing leads on, and so do later turns', () => {
      const s = atFirst(balance);
      const caught: boolean[] = [];
      while (!s.outcome && s.mode === ShipMode.Tethered) {
        const c = transitSim.clone(s);
        tick(c, false);
        flyToNext(c);
        caught.push(c.tBody === SECOND && c.mode === ShipMode.Tethered && c.damageTaken === 0);
        for (let i = 0; i < 6; i++) tick(s, true);
      }
      let run = 0;
      let longest = 0;
      const runs = caught.map((ok) => {
        run = ok ? run + 1 : 0;
        longest = Math.max(longest, run);
        return run;
      });
      const step = 6 * DT;
      expect(longest * step).toBeGreaterThanOrEqual(0.5);
      // Whole turns later the same way opens again.
      expect(runs.filter((n) => n === 1).length).toBeGreaterThanOrEqual(2);
    });

    it('does no harm to a player who never lets go', () => {
      const s = enter(balance);
      while (!s.outcome) tick(s, true);
      expect([s.outcome, s.damageTaken]).toEqual(['exited', 0]);
    });

    it('gives a combo of 5 on the second body', () => {
      // At the old, slow reel the player has to pull. At the new one holding on is enough.
      const reel = balance === DEFAULT_BALANCE && balance.transit.reelAuto < 0.5 ? 1 : 0;
      for (const hold of [0.2, 0.3, 0.4, 0.5]) {
        const s = atFirst(balance);
        for (const from = s.t; s.t < from + hold; ) tick(s, true);
        tick(s, false);
        flyToNext(s);
        expect(s.tBody).toBe(SECOND);
        let best = 0;
        let combo = 0;
        let last = Number.NEGATIVE_INFINITY;
        while (s.mode === ShipMode.Tethered) {
          tick(s, true, reel);
          for (const e of s.events) {
            if (e.type !== 'pickup') continue;
            combo = s.t - last <= balance.transit.comboWindow ? combo + 1 : 1;
            last = s.t;
            best = Math.max(best, combo);
          }
        }
        expect(best, `let go after ${hold} s, ${name}`).toBeGreaterThanOrEqual(COMBO);
      }
    });

    it('pays bronze or better for a chain of four swings or more', () => {
      const { bronze } = balance.medals;
      // A plain pilot: of the releases that lead to a new body, always the one that earns most.
      let s = atFirst(balance);
      const seen = [s.tBody];
      for (;;) {
        let best: TransitState | null = null;
        let most = Number.NEGATIVE_INFINITY;
        for (const c = transitSim.clone(s); c.mode === ShipMode.Tethered && !c.outcome; ) {
          const d = transitSim.clone(c);
          tick(d, false);
          const earned = d.dwEarned;
          if (earned > most) {
            flyToNext(d);
            const fresh = d.mode === ShipMode.Tethered && !seen.includes(d.tBody);
            if (fresh && spec.bodies[d.tBody]!.orbit && d.damageTaken === 0) {
              best = d;
              most = earned;
            }
          }
          for (let i = 0; i < 6; i++) tick(c, true);
        }
        if (!best) break;
        s = best;
        seen.push(s.tBody);
      }
      expect(seen.length).toBeGreaterThan(4);
      expect(s.dwEarned / SAMPLE_CONTEXT.dwPar).toBeGreaterThanOrEqual(bronze);
    });
  });
});
