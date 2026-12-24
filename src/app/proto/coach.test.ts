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
  return { vx: 0, vy: 0, vz: speed, nose, seconds: 0, driftSeconds: 0, slingSeconds: 0 };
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

  it('count a circle, whichever way round, and not a weave', () => {
    const fly = (way: (t: number) => number): boolean => {
      const drills = new Drills();
      for (let t = 0; t < 8; t += 1 / 120) {
        const a = way(t);
        const [vx, vz] = [300 * Math.sin(a), 300 * Math.cos(a)];
        drills.see([], { ...at(300), vx, vz, seconds: t }, false);
      }
      return drills.done.follow;
    };
    expect(fly((t) => t)).toBe(true);
    expect(fly((t) => -t)).toBe(true);
    expect(fly((t) => Math.sin(2 * t))).toBe(false);
    expect(fly((t) => 0.2 * t)).toBe(false);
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

  it('count a drift with the nose off to the side, and not one straight ahead', () => {
    const drills = new Drills();
    const slide = (degrees: number, from: number) => {
      for (let t = 0; t <= 1; t += 0.1)
        drills.see([], { ...at(160, degrees), seconds: from + t, driftSeconds: from + t }, false);
    };
    slide(0, 0);
    expect(drills.done.drift).toBe(false);
    slide(80, 1);
    expect(drills.done.drift).toBe(true);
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
      ...{ follow: false, drift: false, swing: false, stop: true, aside: false },
      ...{ slide: true, skim: true, row: false },
    });
    expect(drills.see([{ type: 'skim' }], at(12), true)).toBe(false);
  });
});
