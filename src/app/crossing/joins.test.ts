import { expect, it } from 'vitest';
import { crossing } from '@/sim';
import { Joins } from './joins';

it('keeps the longest frame at each join, and none from between them', () => {
  const c = crossing.showingOf(crossing.planCrossing(4, 1));
  const joins = new Joins();
  joins.see(c, -0.001, 0.9);
  joins.see(c, 0.02, 0.016);
  joins.see(c, 0.05, 0.034);
  joins.see(c, c.total / 2, 0.2);
  joins.see(c, c.total - 0.1, 0.021);
  joins.see(c, c.total + 0.5, 0.017);
  expect(`${joins}`).toBe('longest frame 34 ms at the gate, 21 ms at the arrival');
  joins.start();
  expect(`${joins}`).toBe('longest frame 0 ms at the gate, 0 ms at the arrival');
});
