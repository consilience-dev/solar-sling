import { describe, expect, it } from 'vitest';
import { WHEN } from '@/render/story/attack/script';
import { LINES, lineAt } from './lines';

describe('the lines over the attack', () => {
  it('never talk over each other', () => {
    for (let i = 1; i < LINES.length; i++)
      expect(LINES[i]!.at).toBeGreaterThanOrEqual(LINES[i - 1]!.at + LINES[i - 1]!.long - 1e-9);
  });

  it('fall where the picture needs them', () => {
    expect(lineAt(WHEN.warp)).toBeUndefined();
    expect(lineAt(WHEN.warnCharge + 0.5)?.says).toContain('weapons');
    expect(lineAt(WHEN.warn + 0.1)).toBeUndefined();
    expect(lineAt(WHEN.beam - 2.5)?.says).toContain('charging');
  });

  it('leave a silence after each call', () => {
    const calls = LINES.filter((l) => /Unknown ship|say again/.test(l.says));
    expect(calls.length).toBe(2);
    for (const l of calls) expect(lineAt(l.at + l.long + 0.3)).toBeUndefined();
  });
});
