import { describe, expect, it } from 'vitest';
import { humOf, toGameEvents } from './sound';

describe("the prototype's events as the game's sounds", () => {
  it('plays a hit as damage from debris with the hull that is left', () => {
    expect(toGameEvents([{ type: 'hit', index: 4 }], 3, 0)).toEqual([
      { type: 'damage', amount: 1, cause: 'debris', hull: 3 },
    ]);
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
