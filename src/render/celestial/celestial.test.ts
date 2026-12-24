import { describe, expect, it } from 'vitest';
import { bodies } from '@/sim';
import { EXHIBITS } from './exhibits';
import { shapeOf, sumAt } from './looks/star/shape';
import { fallOver } from './looks/stream/fall';
import { planOf } from './system-view';

const looksOf = (system: bodies.BodySystem) => planOf(system).plans.map(({ look }) => look);
const { SYSTEMS } = bodies;

describe('which looks a system needs', () => {
  it('draws every body once', () => {
    for (const { id, system } of EXHIBITS) {
      const { layout, plans } = planOf(system());
      const drawn = plans.flatMap(({ look, members }) =>
        look === 'stream' ? [] : look === 'blackHolePair' ? members : [members[0]!],
      );
      expect(drawn.sort(), id).toEqual(layout.bodies.map((_, i) => i));
    }
  });

  it('adds a stream only where a star is full and the other has room', () => {
    expect(looksOf(SYSTEMS['white-dwarf-pair']()).sort()).toEqual(['star', 'star', 'stream']);
    expect(looksOf(SYSTEMS['touching-stars']())).toContain('stream');
    expect(looksOf(SYSTEMS['shared-skin']())).toEqual(['star', 'star']);
    expect(looksOf(SYSTEMS['two-suns']())).not.toContain('stream');
  });

  it('lets gas fall from the full star, not to it', () => {
    const { layout, plans } = planOf(SYSTEMS['white-dwarf-pair']());
    const { members } = plans.find(({ look }) => look === 'stream')!;
    expect(members.map((i) => layout.bodies[i]!.body.id)).toEqual(['light', 'heavy']);
  });

  it('draws two near holes as one, and two far ones apart', () => {
    const system = SYSTEMS['black-hole-pair']();
    expect(looksOf(system)).toEqual(['blackHolePair']);
    const pair = system.bodies as bodies.Pair;
    const wide = { ...system, bodies: { ...pair, apart: pair.apart * 100 } };
    expect(looksOf(wide)).toEqual(['blackHole', 'blackHole']);
  });
});

describe('the shape of a star that another pulls at', () => {
  it('is a ball when the other is far', () => {
    expect(shapeOf(100, 1).farthest).toBeCloseTo(1, 3);
  });

  it('is longer toward the other one, the nearer that is', () => {
    const [far, near] = [shapeOf(5, 1).farthest, shapeOf(3, 1).farthest];
    expect(far).toBeGreaterThan(1.001);
    expect(near).toBeGreaterThan(far);
    expect(near).toBeLessThan(1.5);
  });

  it('has the same sum at its tip and at its pole', () => {
    const { level, farthest } = shapeOf(3, 1);
    expect(sumAt(farthest, 0, 0, 3, 1)).toBeCloseTo(level, 5);
    expect(sumAt(0, 0, farthest, 3, 1)).toBeLessThan(level);
  });

  it('meets the other one without a slit when they share a skin', () => {
    const [a, b] = [1.14, 0.55];
    const [large, small] = [bodies.lobeOf(a / b), bodies.lobeOf(b / a)];
    const one = shapeOf(1 / large, b / a, true);
    const two = shapeOf(1 / small, a / b, true);
    const reach = one.neck * large + two.neck * small;
    expect(reach).toBeGreaterThan(1);
    expect(reach).toBeLessThan(1.04);
  });
});

describe('gas that falls from one star to the other', () => {
  const fall = (radius: number) => fallOver(bodies.balancePoint(1, 1), 1, radius, bodies.lobeOf(1));

  it('hits a large star, and makes a disc round a small one', () => {
    expect(fall(0.2).disc).toBeNull();
    const { disc, places } = fall(0.005);
    expect(disc).toBeGreaterThan(0.1);
    expect(disc).toBeLessThan(bodies.lobeOf(1));
    const end = places.at(-1)!;
    expect(Math.hypot(end.x - 1, end.y)).toBeCloseTo(disc!, 2);
  });

  it('falls behind the line between them, since they turn', () => {
    // Seen by somebody who turns with them, the way bends against the turn.
    expect(fall(0.005).places.at(-1)!.y).toBeLessThan(0);
  });
});
