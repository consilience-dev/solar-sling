import { describe, expect, it } from 'vitest';
import { SHOTS as LIST, secondOf, shotAt } from './shots.js';

type Vec = [number, number, number];
type Key = [number, Vec, Vec, number, number?];
type Shot = {
  long: number;
  t: [number, number];
  clock?: [number, number];
  keys: Key[];
  alone?: boolean;
  without?: boolean;
  crowd?: unknown;
  rests?: number;
};
const SHOTS = LIST as unknown as Record<string, Shot>;
const ids = Object.keys(SHOTS);
/** Where the door of his hallway stands (cm), and when it has shut (the set's second). */
const DOOR = 47;
const SHUT = 2.82;

/** The shot with that number; the test fails when it is gone. */
const of = (id: string): Shot => {
  const s = SHOTS[id];
  if (!s) throw new Error(`There is no shot ${id}.`);
  return s;
};
const at = (id: string, sec: number, dur: number) =>
  shotAt(id, sec / dur, { where: () => [0, 0, 0, 0], eyes: [0, 161, 25], sec });

describe('the shots of the hallway', () => {
  it('has a camera for any length of a shot, and it never jumps', () => {
    for (const id of ids)
      for (const stretch of [0.6, 1, 1.4]) {
        const dur = of(id).long * stretch;
        let last: Vec | null = null;
        for (let i = 0; i <= dur * 60; i++) {
          const { forced } = at(id, i / 60, dur);
          for (const v of [...forced.eye, ...forced.aim, forced.fov]) expect(v).not.toBeNaN();
          const { eye } = forced;
          if (last) {
            const step = Math.hypot(
              ...eye.map((v: number, c: number) => v - ((last as Vec)[c] ?? 0)),
            );
            // 32 flies through the whole hall; nothing is faster than that.
            expect(step, `${id} at ${i / 60} s`).toBeLessThan(45 / stretch);
          }
          last = eye;
        }
      }
  });

  it('lets him and the set go at their own pace, whatever the length', () => {
    for (const id of ids) {
      const { t, rests = Number.POSITIVE_INFINITY } = of(id);
      const sec = Math.min(1, rests);
      expect(secondOf(id, 0.1, sec) - t[0]).toBeCloseTo(t[0] === t[1] ? 0 : sec, 6);
      expect(secondOf(id, 0.9, sec)).toBe(secondOf(id, 0.1, sec));
    }
  });

  it('plays his fall once: 50 goes on where 49 ends', () => {
    expect(of('50').t[0]).toBe(of('49').t[1]);
  });

  it('shows nobody but him in the hallway once the door has shut', () => {
    for (const id of ids)
      if (of(id).crowd) expect((of(id).clock as [number, number])[1]).toBeLessThan(SHUT);
  });

  it('stays on one side of the line between the two, so that he is on the left', () => {
    for (const id of ids) for (const [, eye] of of(id).keys) expect(eye[0], id).toBeLessThan(0);
  });

  it('leaves him before the door when the wind drags him', () => {
    expect(LIST[26].kneels.z).toBeLessThan(DOOR);
  });

  // 17 begins on the glass roof and sinks, so it is its last picture that 24 shows again, cut open.
  it('ends on the whole hall as 24 shows it cut open', () => {
    expect(of('17').keys.at(-1)?.slice(1)).toEqual(of('24').keys[0]?.slice(1));
    expect(of('17').clock?.[1]).toBeLessThan(1.32);
  });
});
