import { describe, expect, it } from 'vitest';
import type { SlingOffer } from './adapter';
import { Coach, Drills } from './coach';

const rock = (coach: Coach, isRinged: boolean, isReady = true, dt = 0.1) =>
  coach.prompt({ isRocked: isRinged, isTooLate: false }, { hasDodge: isReady, line: null }, dt);

const comes = (coach: Coach, isRocked: boolean, isTooLate: boolean, line: SlingOffer = null) =>
  coach.prompt({ isRocked, isTooLate }, { hasDodge: true, line }, 0.1);

describe('prompts', () => {
  it('come while a rock has its ring, for the first three rocks only', () => {
    const coach = new Coach();
    const seen = Array.from({ length: 5 }, () => {
      const up = [rock(coach, true), rock(coach, true)];
      expect(rock(coach, false, true, 1)).toBe(null);
      return up[0] === 'dodge' && up[1] === 'dodge';
    });
    expect(seen).toEqual([true, true, true, false, false]);
    expect(coach.shown).toBe(3);
  });

  it('take a ring that flickers for one rock, and stop when the dodge is used', () => {
    const coach = new Coach();
    rock(coach, true);
    expect(rock(coach, false)).toBe('dodge');
    rock(coach, true);
    expect(coach.shown).toBe(1);
    expect(rock(coach, true, false)).toBe(null);
  });

  it('go soon after the way is clear, and stay the same prompt while the reason flickers', () => {
    const coach = new Coach();
    expect(rock(coach, true)).toBe('dodge');
    expect(rock(coach, false, true, 0.2)).toBe('dodge');
    expect(rock(coach, false, true, 0.2)).toBe(null);
    expect(rock(coach, true)).toBe('dodge');
    expect(coach.shown).toBe(1);
  });

  it('name the stall when the engine alone is too late, but a rock comes first', () => {
    const coach = new Coach();
    expect(comes(coach, false, true)).toBe('stall');
    expect(comes(coach, true, true)).toBe('dodge');
  });

  it('are gone for a move that the player has done twice, and only for that one', () => {
    const coach = new Coach();
    coach.saw({ type: 'stall' });
    coach.saw({ type: 'stall' });
    expect(comes(coach, false, true)).toBe(null);
    expect(comes(coach, true, false)).toBe('dodge');
  });

  it('name the sling before the stall on a ship that can throw one', () => {
    const coach = new Coach();
    expect(comes(coach, false, true, 'holds')).toBe('sling');
    expect(comes(coach, false, true, 'pays')).toBe('costlySling');
    expect(comes(coach, true, true, 'holds')).toBe('dodge');
    coach.saw({ type: 'sling' });
    coach.saw({ type: 'sling' });
    rock(coach, false, true, 1);
    expect(comes(coach, false, true, 'holds')).toBe(null);
    expect(comes(new Coach(), false, true, null)).toBe('stall');
  });

  it('say what a gas does once in a flight for each kind of it', () => {
    const coach = new Coach();
    const met = () =>
      (['stream', 'stream', 'mist', 'stream'] as const).map((g) => coach.meetsGas(g));
    expect(met()).toEqual([true, false, true, false]);
    coach.newFlight();
    expect(met()).toEqual([true, false, true, false]);
  });

  it('tell a pilot who holds the engine on to let go, once in a flight and three times in all', () => {
    const coach = new Coach();
    const fly = (seconds: number, speed: number, isOn = true) => {
      let said = 0;
      for (let i = 0; i < seconds * 60; i++) said += coach.letGo(isOn, speed, 1 / 60) ? 1 : 0;
      return said;
    };
    expect(fly(9, 300)).toBe(0);
    expect(fly(0.1, 400, false)).toBe(0);
    expect(fly(2.8, 400)).toBe(0);
    expect(coach.letGo(true, 400, 1, false)).toBe(false);
    expect(fly(9, 400)).toBe(1);
    const more = [1, 2, 3].map(() => {
      coach.newFlight();
      return fly(9, 400);
    });
    expect(more).toEqual([1, 1, 0]);
  });

  it('say how to get out of a stream once it has held the ship for a while, once each time', () => {
    const coach = new Coach();
    const held = (seconds: number, canShow = true) => {
      let said = 0;
      for (let i = 0; i < seconds * 60; i++) said += coach.heldByGas(true, 1 / 60, canShow) ? 1 : 0;
      return said;
    };
    expect(held(1.8)).toBe(0);
    // Another line is up, and this one comes after it.
    expect(held(3, false)).toBe(0);
    expect(held(9)).toBe(1);
    const more = [1, 2, 3].map(() => {
      coach.heldByGas(false, 1 / 60);
      return held(3);
    });
    expect(more).toEqual([1, 1, 0]);
  });

  it('explain each thing three times, and count the hints of each flight', () => {
    const coach = new Coach();
    expect([1, 2, 3, 4].map(() => coach.explain('skim'))).toEqual([true, true, true, false]);
    expect(coach.explain('mist')).toBe(true);
    expect(coach.shown).toBe(4);
    coach.newFlight();
    expect(coach.shown).toBe(0);
  });
});

/** A ship that travels ahead at a speed, with the nose turned away from its travel by an angle in degrees. */
const at = (speed: number, turned = 0) => {
  const angle = (turned * Math.PI) / 180;
  const nose: [number, number, number] = [Math.sin(angle), 0, Math.cos(angle)];
  return { vx: 0, vy: 0, vz: speed, nose, slingSeconds: 0 };
};

describe('drills', () => {
  it('count a stall that took what it can from a ship too fast to be stopped by one', () => {
    const drills = new Drills();
    drills.see([{ type: 'stall' }], at(280), true);
    expect(drills.see([], at(180), true)).toBe(false);
    expect(drills.see([], at(80), true)).toBe(true);
  });

  it('count a stall with the nose off to the side as the second press', () => {
    const drills = new Drills();
    drills.see([{ type: 'stall' }], at(160, 40), true);
    drills.see([], at(5, 40), true);
    expect(drills.done).toMatchObject({ stop: true, aside: false });
    drills.see([{ type: 'stall' }], at(160, 90), true);
    expect(drills.see([], at(5, 90), true)).toBe(true);
    expect(drills.done.aside).toBe(true);
  });

  it('count a swing that was held for a while and let go, and not a line that parted', () => {
    const swing = (seconds: number, cause: 'release' | 'parted'): boolean => {
      const drills = new Drills();
      drills.see([{ type: 'sling' }], { ...at(300), slingSeconds: 2 }, false);
      drills.see([{ type: 'slingEnd', cause }], { ...at(300), slingSeconds: 2 + seconds }, false);
      return drills.done.swing;
    };
    expect(swing(1, 'release')).toBe(true);
    expect(swing(0.2, 'release')).toBe(false);
    expect(swing(1, 'parted')).toBe(false);
  });

  it('are ticked by doing them, each once, in any order', () => {
    const drills = new Drills();
    expect(drills.see([{ type: 'stall' }], at(160), true)).toBe(false);
    expect(drills.see([], at(10), false)).toBe(false);
    expect(drills.see([{ type: 'dodge', removed: 0 }], at(160), false)).toBe(false);
    expect(drills.see([{ type: 'skim' }], at(160), false)).toBe(true);
    expect(drills.see([], at(12), true)).toBe(true);
    expect(drills.see([{ type: 'dodge', removed: 60 }], at(160), false)).toBe(true);
    expect(drills.done).toEqual({
      ...{ swing: false, stop: true, aside: false },
      ...{ slide: true, skim: true, row: false },
    });
    expect(drills.see([{ type: 'skim' }], at(12), true)).toBe(false);
  });
});
