import { expect, it } from 'vitest';
import { ARCHETYPE_IDS } from '@/contracts';
import { REASON_NAMES, reasonOf } from './reasons';

it('gives every kind of system one headline, and uses all three', () => {
  const reasons = ARCHETYPE_IDS.map(reasonOf);
  expect(new Set(reasons)).toEqual(new Set(Object.keys(REASON_NAMES)));
});
