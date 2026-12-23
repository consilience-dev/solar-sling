import { describe, expect, it } from 'vitest';
import { darken, lighten } from './object';

describe('paint', () => {
  it('can be darkened and lightened more than once', () => {
    expect(darken('#ffffff')).toBe('#cc87b3');
    expect(darken(darken('#ffffff'))).toMatch(/^#[0-9a-f]{6}$/);
    expect(lighten(darken('#000000'), 1)).toBe('#fff3d6');
  });
});
