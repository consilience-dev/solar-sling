import { describe, expect, it } from 'vitest';
import type { DMathApi, LorentzApi, PrngApi } from '@/contracts/core-api';
import * as dmath from './dmath';
import * as core from './index';
import * as lorentz from './lorentz';
import * as prng from './prng';

// The annotations are the real check: typecheck fails when an export drifts from the contract.
const api: { dmath: DMathApi; prng: PrngApi; lorentz: LorentzApi } = { dmath, prng, lorentz };

describe('core API', () => {
  it('exports every module', () => {
    expect(Object.keys(api)).toHaveLength(3);
  });
  it('re-exports everything from the barrel', () => {
    // `export *` silently drops a name that two modules share, so check each one.
    for (const module of [dmath, prng, lorentz]) {
      for (const [name, value] of Object.entries(module)) {
        if (name !== 'default') expect(core).toHaveProperty(name, value);
      }
    }
    expect(core.dmath).toBe(dmath.default);
  });
  it('wraps angles to (-PI, PI]', () => {
    const { wrapPi, PI } = dmath;
    expect(wrapPi(PI)).toBeCloseTo(PI, 12);
    expect(wrapPi(-PI)).toBeCloseTo(PI, 12);
    expect(wrapPi(3 * PI + 0.1)).toBeCloseTo(-PI + 0.1, 12);
    expect(wrapPi(-0.5)).toBe(-0.5);
  });
});
