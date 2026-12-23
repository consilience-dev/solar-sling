import { expect, it } from 'vitest';
import { slingSystem } from '../systems';
import { showsOrbit } from './marks';

it('shows the orbits of the worlds and never one of the star, wherever the star stands', () => {
  for (let i = 0; i < 6; i++) {
    const { bodies } = slingSystem(i, 5).spec;
    expect(bodies.filter(showsOrbit).map((b) => b.id)).toEqual(bodies.slice(1).map((b) => b.id));
  }
});
