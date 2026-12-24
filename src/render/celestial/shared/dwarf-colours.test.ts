import { describe, expect, it } from 'vitest';
import { bodies } from '@/sim';
import { dwarfColours, fierceness } from './dwarf-colours';

describe('the colours of white dwarfs', () => {
  const { bodies: placed } = bodies.layOut(bodies.whiteDwarfPair());
  const [small, large] = placed.map(({ body }) => body) as [bodies.Body, bodies.Body];

  it('tells the two of the Pair apart: the one with more light is blue, the other golden', () => {
    expect(small.radius).toBeLessThan(large.radius);
    const [fierce, calm] = [dwarfColours(small.kelvin!), dwarfColours(large.kelvin!)];
    expect(fierce.edge.b).toBeGreaterThan(2 * fierce.edge.r);
    expect(calm.edge.r).toBeGreaterThan(2 * calm.edge.b);
    expect(calm.face.r).toBeGreaterThan(calm.face.b);
    expect(fierceness(small.kelvin!) - fierceness(large.kelvin!)).toBeGreaterThan(0.8);
  });

  it('leaves one that stands alone, like Sirius B, blue', () => {
    const { edge } = dwarfColours(bodies.bodyOf('white-dwarf', 'one').kelvin!);
    expect(edge.b).toBeGreaterThan(2 * edge.r);
  });
});
