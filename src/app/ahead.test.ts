import { expect, it, vi } from 'vitest';
import type { CruiseState, GameMode, LegSpec, RunConfig, TransitView } from '@/contracts';
import { DEFAULT_BALANCE } from '@/contracts';
import { run as runLogic } from '@/sim';
import {
  createAhead,
  flightLoadedOnce,
  likelyArrival,
  rememberContent,
  systemLoadedOnce,
} from './ahead';
import { fixtureContent } from './content';
import type { FlightView } from './types';

const CONFIG: RunConfig = {
  seed: 5,
  difficulty: 'main',
  length: 'snack',
  reason: 'hungry',
  daily: null,
};
const FRAMES = 60;

function setUp() {
  const content = rememberContent(fixtureContent(DEFAULT_BALANCE));
  const map = content.map(CONFIG);
  const run = runLogic.createRun(CONFIG, DEFAULT_BALANCE);
  const done: string[] = [];
  let busy = 0;
  const work = (name: string) => {
    done.push(name);
    busy = 3;
  };
  const flight: FlightView = {
    load: vi.fn(async () => void done.push(`load flight${busy > 0 ? ' too early' : ''}`)),
    update: vi.fn(),
    dispose() {},
  };
  const system: TransitView = {
    load: vi.fn(async () => void done.push('load system')),
    update: vi.fn(),
    dispose() {},
  };
  let underway: CruiseState | null = null;
  const errors: unknown[] = [];
  const ahead = createAhead({
    content,
    flight: flightLoadedOnce(flight),
    system: systemLoadedOnce(system),
    underway: () => underway,
    rehearsals: {
      flight: () => work('flight'),
      system: ({ nodeId }) => work(`system ${nodeId}`),
      loadedSystem: () => void done.push('compile system'),
      step: () => busy > 0 && busy-- > 0,
      clear: () => void done.push('clear'),
    },
    session: () => ({ run, map, balance: DEFAULT_BALANCE, spec: null, progress: null }),
    onError: (error) => errors.push(error),
  });
  const stay = (mode: GameMode) => {
    for (let i = 0; i < FRAMES; i++) ahead.step(mode);
  };
  return {
    content,
    map,
    run,
    done,
    errors,
    ahead,
    system,
    stay,
    fly: (s: Partial<CruiseState>) => {
      underway = s as CruiseState;
    },
  };
}

it('builds the flight on the map, once its shaders are ready, and then rehearses every next system', async () => {
  const { map, run, done, errors, stay, ahead } = setUp();
  expect(ahead.isFlightReady()).toBe(false);
  stay('map');
  await Promise.resolve();
  expect(ahead.isFlightReady()).toBe(true);
  const next = map.edges.filter((e) => e.from === run.nodeId).map((e) => `system ${e.to}`);
  expect(done).toEqual(['flight', 'load flight', ...next]);
  // The upgrade screen before the map leads to the same flight.
  stay('upgrade');
  expect(done).toHaveLength(2 + next.length);
  expect(errors).toEqual([]);
});

it('rehearses only behind menus, and the samples only once', () => {
  const { done, stay } = setUp();
  stay('transit');
  expect(done).toEqual([]);
  stay('title');
  const samples = done.length;
  expect(samples).toBeGreaterThan(0);
  stay('ending');
  stay('title');
  expect(done).toHaveLength(samples);
});

it('builds the next system during the flight, and another one when the ship has turned away', async () => {
  const { content, map, run, done, system, stay, fly } = setUp();
  const leg = content.leg(map, run.nodeId);
  const [a, b] = leg.destinations;
  const flight = { leg, outcome: null, targetNode: a!.nodeId, x: b!.x, y: b!.y };
  stay('cruise');
  expect(done).toEqual([]);
  fly({ ...flight, z: 0 });
  stay('cruise');
  await Promise.resolve();
  expect(done).toEqual(['clear', 'load system', 'compile system']);
  expect(system.load).toHaveBeenLastCalledWith(content.system(map, a!.nodeId));
  fly({ ...flight, z: leg.length * 0.9 });
  stay('cruise');
  await Promise.resolve();
  expect(done.slice(3)).toEqual(['clear', 'load system', 'compile system']);
  expect(system.load).toHaveBeenLastCalledWith(content.system(map, b!.nodeId));
});

it('finishes the samples on the next menu when the player leaves the title at once', () => {
  const { done, stay, ahead } = setUp();
  for (let i = 0; i < 14; i++) ahead.step('title');
  const early = done.length;
  stay('transit');
  expect(done).toHaveLength(early);
  stay('ending');
  expect(done.length).toBeGreaterThan(early);
});

it('goes by the chosen destination early on and by the nearest one near the end', () => {
  const destinations = [
    { nodeId: 1, x: -500, y: 0 },
    { nodeId: 2, x: 500, y: 0 },
  ];
  const leg = { length: 1000, destinations } as unknown as LegSpec;
  const at = (z: number) => likelyArrival({ leg, targetNode: 1, x: 400, y: 0, z } as CruiseState);
  expect(at(100)).toBe(1);
  expect(at(900)).toBe(2);
});

it('loads a place again only after it was shown or when loading failed', async () => {
  const load = vi.fn(async () => {});
  const view = flightLoadedOnce({ load, update() {}, dispose() {} });
  const leg = {} as LegSpec;
  await view.load(leg);
  await view.load(leg);
  expect(load).toHaveBeenCalledTimes(1);
  view.update({} as CruiseState, {} as CruiseState, { alpha: 0, dt: 0, time: 0 }, []);
  await view.load(leg);
  expect(load).toHaveBeenCalledTimes(2);

  const broken = vi.fn(() => Promise.reject(new Error('no')));
  const other = flightLoadedOnce({ load: broken, update() {}, dispose() {} });
  await expect(other.load(leg)).rejects.toThrow('no');
  await expect(other.load(leg)).rejects.toThrow('no');
  expect(broken).toHaveBeenCalledTimes(2);
});

it('makes every place once per map, and again when the help before a choice has changed the map', () => {
  let helps = false;
  const content = rememberContent({
    ...fixtureContent(DEFAULT_BALANCE),
    beforeChoice(map) {
      if (helps) map.nodes[1]!.archetype = 'outpost';
    },
  });
  const map = content.map(CONFIG);
  const run = runLogic.createRun(CONFIG, DEFAULT_BALANCE);
  const system = content.system(map, 0);
  const leg = content.leg(map, 0);
  content.beforeChoice!(map, run);
  expect(content.system(map, 0)).toBe(system);
  expect(content.leg(map, 0)).toBe(leg);
  helps = true;
  content.beforeChoice!(map, run);
  expect(content.system(map, 0)).not.toBe(system);
  // The sky at the end of a flight depends on where it leads.
  const other = content.leg(map, 0);
  expect(other).not.toBe(leg);
  expect(content.leg(content.map(CONFIG), 0)).not.toBe(other);
});

it('makes a flight again when the help changes the kind of a system, whose sky it shows', () => {
  const content = rememberContent({
    ...fixtureContent(DEFAULT_BALANCE),
    beforeChoice(map) {
      map.nodes[1]!.archetype = 'outpost';
    },
  });
  const map = content.map(CONFIG);
  const run = runLogic.createRun(CONFIG, DEFAULT_BALANCE);
  map.nodes[1]!.archetype = 'pulsar';
  const leg = content.leg(map, 0);
  content.beforeChoice!(map, run);
  const changed = content.leg(map, 0);
  expect(changed).not.toBe(leg);
  // Nothing changed this time, so the flight that is ready stays.
  content.beforeChoice!(map, run);
  expect(content.leg(map, 0)).toBe(changed);
});
