import { describe, expect, it } from 'vitest';
import { momentum } from '@/sim';
import { hitCause, humOf, toGameEvents } from './sound';

describe("the prototype's events as the game's sounds", () => {
  it('plays a hit as damage from debris with the hull that is left', () => {
    expect(toGameEvents([{ type: 'hit', index: 4 }], 3, 0)).toEqual([
      { type: 'damage', amount: 1, cause: 'debris', hull: 3 },
    ]);
  });

  it('makes a light knock quieter than a hard blow, and never faint', () => {
    const [light, soft, hard] = [5, 125, 600].map((speed) => {
      const [e] = toGameEvents([{ type: 'hit', index: 4, speed }], 3, 0);
      return e?.type === 'damage' ? e.amount : Number.NaN;
    });
    expect(light).toBeGreaterThanOrEqual(0.6);
    expect(soft).toBeGreaterThan(light!);
    expect(hard).toBe(1);
  });

  it('hears what was hit', () => {
    const rock = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
    const leg = {
      ...momentum.makeLeg(3),
      rocks: [10, 300, 300, 300].map((radius) => ({ ...rock, radius })),
      landmark: { kind: 'station', rock: 2 },
      lamps: [{ x: 0, y: 0, z: 0, light: { at: 1, rate: 1 }, rock: 3 }],
    };
    const heard = [0, 1, 2, 3].map((index) => hitCause(leg, { type: 'hit', index }));
    expect(heard).toEqual(['asteroid', 'planet', 'debris', 'star']);
    expect(hitCause(leg, { type: 'hit', surface: 0 })).toBe('debris');
  });

  it('lets pickups in a row climb, wisps as fuel and orbs as boost', () => {
    const out = toGameEvents(
      [
        { type: 'wisp', index: 2, x: 1, y: 2, z: 3 },
        { type: 'orb', index: 0 },
      ],
      4,
      5,
    );
    expect(out).toEqual([
      { type: 'pickup', kind: 'fuel', amount: 6, id: 2, x: 1, y: 2, z: 3, combo: 6 },
      { type: 'pickup', kind: 'boost', amount: 1, id: 0, x: 0, y: 0, z: 0, combo: 7 },
    ]);
  });

  it('knows a gate, a boost, a dodge, its reset and an empty tank', () => {
    const types = toGameEvents(
      [
        { type: 'gate', index: 1 },
        { type: 'boost' },
        { type: 'dodge' },
        { type: 'flipReset' },
        { type: 'empty' },
      ],
      4,
      0,
    ).map((e) => e.type);
    expect(types).toEqual(['ringPass', 'boost', 'dodge', 'dodgeReset', 'fuelEmpty']);
  });

  it('gives a stall the sound of a dodge, and its return by distance that of a reset', () => {
    const types = toGameEvents([{ type: 'stall' }, { type: 'dodgeReady' }], 4, 0).map(
      (e) => e.type,
    );
    expect(types).toEqual(['dodge', 'dodgeReset']);
  });

  it('makes more of a star that opens the gate than of a ring', () => {
    const heard = (isStar: boolean) =>
      toGameEvents([{ type: 'gate', index: 0 }], 4, 0, [], () => isStar).map((e) => e.type);
    expect(heard(true)).toEqual(['tetherRelease']);
    expect(heard(false)).toEqual(['ringPass']);
  });

  it('ends a flight as an arrival or a wreck', () => {
    expect(toGameEvents([{ type: 'arrive' }], 4, 0)[0]).toMatchObject({
      type: 'arrive',
      towed: false,
    });
    expect(toGameEvents([{ type: 'wreck' }], 0, 0)[0]).toEqual({ type: 'death', cause: 'hull' });
  });
});

it('hums louder the faster the ship flies, and is silent when it hangs still', () => {
  expect(humOf(0)).toBe(0);
  expect(humOf(160)).toBeGreaterThan(humOf(60) + 0.1);
  expect(humOf(400)).toBeGreaterThan(humOf(160) + 0.2);
  expect(humOf(900)).toBe(1);
});
