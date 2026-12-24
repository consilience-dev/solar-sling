import { describe, expect, it } from 'vitest';
import type { Shape } from './fly';
import type { Run, Runs } from './runs';
import { twoStarChecks } from './two-stars';

const run = (finish: number, ship: number, shape: Partial<Shape> = {}): Run => ({
  name: `${finish} s`,
  charge: 1,
  passing: 300,
  inLight: 300,
  finish,
  ship,
  shape: {
    star: 'the large star',
    bright: 300,
    other: 'none',
    isGap: false,
    hasMirror: true,
    side: 0,
    height: 60,
    speed: 400,
    swept: 120,
    past: [],
    ...shape,
  },
});
/** The checks by their id, and by their clock where there is one for each. */
const asked = (perfect: Run[], steady: Run[] = perfect) => {
  const runs: Runs = { perfect, steady, obvious: [], clear: { perfect: [], steady: [] } };
  return Object.fromEntries(
    twoStarChecks(runs).map((c) => {
      const clock = c.id === 'Z18b' ? '' : c.asks.includes('finish clock') ? ' finish' : ' ship';
      return [c.id + clock, c];
    }),
  );
};
const both = { other: 'before', star: 'the small star' } as const;

describe('a system with two stars', () => {
  it('says for each clock whether a road round both is within 3% of the best', () => {
    const near = asked([run(11, 22), run(11.3, 21, both)]);
    expect(near['Z18a finish']!.verdict).toBe('pass');
    expect(near['Z18a finish']!.says).toContain('perfect: 11.30 s, 0.30 s or 2.7% behind');
    expect(near['Z18a ship']!.says).toContain('perfect: 21.00 s, the best');
    const far = asked([run(11, 22), run(11.4, 21, both)]);
    expect(far['Z18a finish']!.verdict).toBe('fail');
    expect(far['Z18a ship']!.verdict).toBe('pass');
    const none = asked([run(11, 22)])['Z18a finish']!;
    expect(none.verdict).toBe('fail');
    expect(none.says).toContain('none arrives');
  });

  it('wants a road that turns round one star only in contention too', () => {
    const at = (large: number, small: number): Partial<Shape> => ({
      past: [large, small].map((turn, i) => ({
        name: ['the large star', 'the small star'][i]!,
        side: 0,
        height: 200,
        bright: 440,
        turn,
      })),
    });
    const pair = run(11, 21, { ...both, ...at(35, 90) });
    expect(asked([pair, run(11.2, 25, at(0, 90))]).Z18b!.verdict).toBe('pass');
    // One that passes the other close by, but does not turn there, is a road round one star.
    expect(asked([run(11, 21, { ...both, ...at(12, 90) })]).Z18b!.verdict).toBe('pass');
    expect(asked([pair, run(12, 25, at(0, 90))]).Z18b!.verdict).toBe('fail');
    expect(asked([pair, run(11.2, 25, { isGap: true, ...at(0, 40) })]).Z18b!.verdict).toBe('fail');
    expect(asked([pair])['Z18a finish']!.says).toContain(
      'it turns 35 degrees at the large star and 90 degrees at the small star',
    );
  });

  it('says for each clock whether its best flight lasts 10 to 14 s', () => {
    const legs = (finish: number, ship: number) => {
      const all = asked([run(finish, 25), run(ship, 22, both)]);
      return [all['Z18c finish']!.verdict, all['Z18c ship']!.verdict];
    };
    expect(legs(10, 14)).toEqual(['pass', 'pass']);
    expect(legs(9.9, 12)).toEqual(['fail', 'pass']);
    expect(legs(10, 14.1)).toEqual(['pass', 'fail']);
  });

  it('asks nothing of a system with one star', () => {
    expect(asked([run(11, 22, { star: '' })])).toEqual({});
  });
});
