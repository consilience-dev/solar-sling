import { describe, expect, it } from 'vitest';
import { ghosts, type map, momentum } from '@/sim';
import {
  fetchedMap,
  fetchMap,
  isOffered,
  MAPS,
  type MapHas,
  type MapPiece,
  mapOf,
  optionsOf,
} from './index';
import STAMPS from './stamps.json';

const SEEDS = [1, 2, 3, 40];
const seedsOf = ({ seeds }: MapPiece): readonly number[] => seeds ?? SEEDS;

/** The plainest options that a map takes. */
const plain = (piece: MapPiece) => optionsOf(piece, { density: 1 });

/** What a map has, asked of the map itself. */
function hasOf({ gates, destination, surfaces }: map.WorldMap): MapHas[] {
  const has: MapHas[] = [];
  if (gates.some(({ light }) => !light)) has.push('rings');
  if (gates.some(({ light }) => light)) has.push('starlight');
  if ((destination as { isShut?: boolean }).isShut) has.push('gate');
  if (surfaces?.length) has.push('surfaces');
  return has;
}

const BODIES: Readonly<Record<string, string>> = {
  'star dwarf': 'white-dwarf',
  star: 'red-dwarf',
  'planet giant': 'gas-giant',
};
function bodiesOf(leg: momentum.FlightLeg): string[] {
  const { landmark, system } = leg as {
    landmark?: { kind: string; look?: string };
    system?: { system: { id: string } };
  };
  if (system) return [system.system.id];
  const body = landmark && BODIES[[landmark.kind, landmark.look].filter(Boolean).join(' ')];
  return body ? [body] : [];
}

describe('the list of maps', () => {
  it('gives every map an id of its own, a name and a line', () => {
    expect(new Set(MAPS.map(({ id }) => id)).size).toBe(MAPS.length);
    for (const { id, name, line, tip, version } of MAPS) {
      // As in the run codes, which take no hyphen.
      expect(id).toMatch(/^[a-z][A-Za-z]{0,31}$/);
      expect(name.length).toBeGreaterThan(2);
      expect(line).toMatch(/^[A-Z].{10,80}\.$/);
      if (tip !== undefined) expect(tip).toMatch(/^[A-Z].{10,120}\.$/);
      expect(Number.isInteger(version) && version > 0).toBe(true);
    }
  });

  it('is plain text, apart from the way to fetch each', () => {
    for (const { load, ...card } of MAPS) expect(JSON.parse(JSON.stringify(card))).toEqual(card);
  });

  it('fetches a map once, and only one that is on the list', async () => {
    expect(fetchedMap('row')).toBeUndefined();
    const file = await fetchMap('row');
    expect(await fetchMap('row')).toBe(file);
    expect(fetchedMap('row')).toBe(file);
    expect(fetchedMap('glide')).toBeUndefined();
    await expect(fetchMap('constructor')).rejects.toThrow('No such map');
  });
});

describe.each(MAPS.map((piece) => [piece.id, piece] as const))('the map %s', (id, piece) => {
  it('has what its entry says, whatever its seed', async () => {
    const file = await piece.load();
    for (const seed of seedsOf(piece)) {
      const leg = file.build(seed, plain(piece));
      expect(hasOf(leg).sort()).toEqual([...piece.has].sort());
      expect(bodiesOf(leg)).toEqual(piece.bodies);
      const own = leg as { id?: string; version?: number };
      if (own.version !== undefined) expect(own.version).toBe(piece.version);
    }
  });

  it('is data that can be written out and read back, and the same every time', async () => {
    const file = await piece.load();
    for (const seed of seedsOf(piece)) {
      const leg = file.build(seed, plain(piece));
      expect(JSON.parse(JSON.stringify(leg))).toEqual(leg);
      expect(file.build(seed, plain(piece))).toEqual(leg);
    }
  });

  it('can be flown', async () => {
    const leg = (await piece.load()).build(seedsOf(piece)[0]!, plain(piece));
    const flight = momentum.createFlight(leg, 0.8);
    const pilot = momentum.carefulPilot();
    for (let i = 0; i < 120; i++) momentum.stepFlight(flight, pilot(flight), 1 / 120);
    expect(flight.seconds).toBeCloseTo(1);
    expect(Number.isFinite(flight.x + flight.y + flight.z)).toBe(true);
  });

  it('builds what its version always built', async () => {
    const file = await piece.load();
    const built = Object.fromEntries(
      seedsOf(piece).map((seed) => [seed, ghosts.courseStamp(file.build(seed, plain(piece)))]),
    );
    const known = (STAMPS as Record<string, { version: number; stamps: object } | undefined>)[id];
    const now = { version: piece.version, stamps: built };
    if (known && known.version === piece.version) {
      expect(built, `${id} has changed, so raise its version in maps.ts`).toEqual(known.stamps);
    }
    expect(known, `write this into stamps.json: "${id}": ${JSON.stringify(now)}`).toEqual(now);
  });
});

it('no map that was ever on the list is gone from it', () => {
  for (const id of Object.keys(STAMPS)) expect(mapOf(id), id).toBeDefined();
});

describe('a map that somebody else names', () => {
  const run = (kind: string, over = {}) => {
    const piece = mapOf(kind)!;
    const id = String(seedsOf(piece)[0]);
    return { kind, id, version: piece.version, options: plain(piece), ...over };
  };

  it.each(MAPS.map(({ id }) => id))('%s is offered as it is, and not in another version', (id) => {
    const { version } = mapOf(id)!;
    expect(isOffered(run(id))).toBe(true);
    expect(isOffered(run(id, { version: version + 1 }))).toBe(false);
  });

  it('is refused when it is out of bounds', () => {
    for (const id of ['', '0', '-1', '1.5', '1e3', '01', '1000000000', 'x'])
      expect(isOffered(run('rings', { id })), id).toBe(false);
    expect(isOffered(run('ladder', { id: '4' }))).toBe(false);
    expect(isOffered(run('lighthouse', { id: '2' }))).toBe(false);
    expect(isOffered({ kind: 'toString', id: '1', version: 1, options: {} })).toBe(false);
    for (const density of [0.4, 2.1, Number.NaN, Number.POSITIVE_INFINITY, '1', undefined])
      expect(isOffered(run('mist', { options: { density } })), String(density)).toBe(false);
    for (const over of [{ isGentle: true }, { isGentle: undefined }, { hasHairpin: false }])
      expect(isOffered(run('rings', { options: { density: 1, isGentle: false, ...over } }))).toBe(
        false,
      );
    expect(isOffered(run('corner', { options: { density: 1, hasKeel: true } }))).toBe(false);
    expect(isOffered(run('corner', { options: { density: 1, hasKeel: false } }))).toBe(true);
  });
});
