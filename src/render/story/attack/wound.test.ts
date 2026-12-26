import { describe, expect, it } from 'vitest';
import plated from '../study/plated.glsl?raw';
import { lighter, swap } from './wound';

describe('the cheaper paint', () => {
  const holes =
    'for (int i = 0; i < 8; i++) if (uTorn[i].w > 0.0) gTorn = 1.0;\n gTorn += 0.55 * (pf(vShip) - 0.5);';

  it('reads its noise from a grid, and keeps the rest of the paint', () => {
    const out = lighter(`${plated}\n${holes}\nrest`);
    expect(out).toContain('tGrain');
    expect(out).not.toContain('PH(');
    expect(out).toContain('float pf(vec3 p)');
    expect(out).toContain('vec4 plates(');
    expect(out).toContain('rest');
  });

  it('says so when the paint it expects is gone', () => {
    expect(() => swap('void main() {}', /pn3/, '')).toThrow('has changed');
  });
});
