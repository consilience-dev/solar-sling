/** Generated stages flown in the real Transit sim. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_BALANCE } from '@/contracts/balance';
import { ARCHETYPE_IDS } from '@/contracts/galaxy';
import type { SystemSpec } from '@/contracts/system';
import type { TransitState } from '@/contracts/transit';
import { transitSim } from '@/sim/transit';
import { entryRapidities, passThroughLane } from './checks';
import { ARCHETYPES, generateSystem, homeSystem } from './index';
import { parEntryW } from './kit';
import { SAMPLE_CONTEXT, sampleNode, sampleParams } from './testing';

const MAX_TICKS = 40_000;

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

describe('outpost', () => {
  it('docks a ship that just holds the anchor, after flying down the welcome trail', () => {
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
      // The trail is fuel now that nobody goes hungry. The ship must pass right through it.
      const trail = spec.pickups.filter((p) => p.kind === 'fuel' && p.body === -1).slice(0, 4);
      const taken = spec.pickups.filter((_, i) => docked[0]!.pickupTaken[i] === 1);
      expect(taken).toEqual(expect.arrayContaining(trail));
      expect(docked[0]!.collected.fuel).toBeGreaterThan(5);
    }
  });
});

describe('homeSystem', () => {
  const spec = homeSystem(sampleNode('sunlike', 1, 0), SAMPLE_CONTEXT);
  const { startW } = DEFAULT_BALANCE.run;

  /** Lets go at `first`, holds again as soon as the ship has left that ring, lets go at `second`. */
  const lesson = (
    first: number,
    second = Number.POSITIVE_INFINITY,
    untilCaught = false,
    each: (s: TransitState) => void = () => {},
  ) => {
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
      each(s);
    }
    return s;
  };

  it('reaches par with two swings from the centre lane, using nothing but the anchor', () => {
    const s = lesson(10.5, 17.72);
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
    let overheated = 0;
    lesson(Number.POSITIVE_INFINITY, undefined, false, (s) => {
      if (s.events.some((e) => e.type === 'tetherRelease' && e.forced)) overheated ||= s.t;
    });
    expect(overheated).toBeGreaterThan(0);
    expect(caught(overheated + 0.5)).toBe(true);
  });
});
