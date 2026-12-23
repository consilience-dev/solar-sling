import { describe, expect, it } from 'vitest';
import type { SystemSpec } from '@/contracts';
import { fxSunlike, TRANSIT_FIXTURES } from './fixtures';
import { validateSpec } from './validate';

const fixtures = Object.entries(TRANSIT_FIXTURES);

describe('validateSpec', () => {
  it.each(fixtures)('%s passes', (_, { spec }) => {
    expect(validateSpec(spec)).toEqual([]);
  });

  type Break = (s: SystemSpec) => void;
  const planet = (s: SystemSpec) => s.bodies[2]!;
  const cases: Array<[string, Break]> = [
    ['is not its index', (s) => (planet(s).id = 7)],
    ['does not come before it', (s) => (planet(s).parent = 5)],
    ['minRadius is inside the body', (s) => (planet(s).anchor!.minRadius = planet(s).radius)],
    [
      'minRadius is inside the body',
      (s) => {
        planet(s).anchor!.minRadius = planet(s).radius + 1.5;
        planet(s).pulsation = { period: 5, amplitude: 0.5, phase0: 0 };
      },
    ],
    ['leaves the stage disc', (s) => (planet(s).anchor!.ringRadius = 400)],
    ['needs exactly 3 entry lanes', (s) => s.entryLanes.pop()],
    ['is not finite', (s) => (planet(s).orbit!.argPeri = Number.NaN)],
    ['moves at up to', (s) => (planet(s).orbit!.period /= 3)],
    ['eccentricity', (s) => (planet(s).orbit!.e = 0.97)],
    ['no body 99', (s) => (s.pickups[0]!.body = 99)],
  ];
  it.each(cases)('reports: %s', (message, breakIt) => {
    const spec = structuredClone(fxSunlike);
    breakIt(spec);
    expect(validateSpec(spec).join('\n')).toContain(message);
  });
});
