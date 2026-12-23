import { expect, it } from 'vitest';
import { Knobs } from './knobs';

it('scales a column of the difficulty for every system and finds its way back', () => {
  const rows = [
    { gate: 0.26, burn: 4, name: 'home' },
    { gate: 0.17, burn: 4, name: 'next' },
  ];
  const knobs = new Knobs(rows);
  expect(knobs.list.map((k) => k.key)).toEqual(['gate', 'burn']);
  knobs.set('gate', 0.5);
  knobs.set('gate', 2);
  expect(rows.map((r) => r.gate)).toEqual([0.52, 0.34]);
  expect(rows[0]!.burn).toBe(4);
  knobs.reset();
  expect(rows.map((r) => r.gate)).toEqual([0.26, 0.17]);
  expect(knobs.scale('gate')).toBe(1);
});
