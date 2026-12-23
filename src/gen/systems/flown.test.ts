/** Generated stages flown in the real Transit sim. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_BALANCE } from '@/contracts/balance';
import { ARCHETYPE_IDS } from '@/contracts/galaxy';
import type { SystemSpec } from '@/contracts/system';
import type { TransitState } from '@/contracts/transit';
import { makeRng } from '@/core';
import { transitSim } from '@/sim/transit';
import { entryRapidities, laneIsClear, passThroughLane } from './checks';
import { ARCHETYPES, generateSystem, homeSystem, systemProblems } from './index';
import { parEntryW } from './kit';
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

describe('the lane that checks.ts calls safe', () => {
  it.each(ARCHETYPE_IDS)('%s: crosses unharmed in the sim', (id) => {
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

describe('homeSystem', () => {
  const spec = homeSystem(sampleNode('sunlike', 1, 0), SAMPLE_CONTEXT);
  const { startW } = DEFAULT_BALANCE.run;

  /** Lets go at `first`, holds again as soon as the ship has left that ring, lets go at `second`. */
  const lesson = (first: number, second = Number.POSITIVE_INFINITY, untilCaught = false) => {
    const { ship, run } = DEFAULT_BALANCE;
    const s = transitSim.create(
      spec,
      { lane: 1, w: startW },
      ship,
      { ...run.start },
      DEFAULT_BALANCE,
    );
    for (let i = 0; i < MAX_TICKS && !s.outcome; i++) {
      if (untilCaught && s.tethers === 2) break;
      // `sweepBody` is set only while the ship is free and still inside the ring it left.
      const between = s.t >= first && (s.t < first + 0.1 || s.sweepBody >= 0);
      transitSim.step(s, { anchor: !between && s.t < second, steer: 0, boost: false });
    }
    return s;
  };

  it('reaches par with two swings from the centre lane, using nothing but the anchor', () => {
    const s = lesson(10.3, 16.1);
    expect([s.outcome, s.damageTaken, s.tethers]).toEqual(['exited', 0, 2]);
    expect(s.w - startW).toBeGreaterThanOrEqual(SAMPLE_CONTEXT.dwPar);
    expect(Math.abs(s.exitBearing)).toBeLessThan(0.35);
  });

  it('forgives a first-time player: early, late or never letting go leads to the second planet', () => {
    const caught = (first: number) => {
      const s = lesson(first, undefined, true);
      return s.tethers === 2 && s.tBody === 3 && s.damageTaken === 0;
    };
    const step = 0.05;
    let seconds = 0;
    for (let first = 8.2; first < 12; first += step) if (caught(first)) seconds += step;
    expect(seconds).toBeGreaterThan(0.4);
    // The line has overheated and let go by itself; the player presses again.
    expect(caught(12.5)).toBe(true);
  });
});
