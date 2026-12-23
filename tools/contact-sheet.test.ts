import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { assemble, planRows, shrink } from './contact-sheet.mjs';

describe('contact sheet', () => {
  it('puts each numbered series in its own row, in order', () => {
    expect(planRows(['tr-b-100', 'tr-b-25', 'tr-a-50', 'tr-a-00', 'cine-dock'])).toEqual([
      ['cine-dock'],
      ['tr-a-00', 'tr-a-50'],
      ['tr-b-25', 'tr-b-100'],
    ]);
  });
  it('averages colours and lays pictures side by side', () => {
    const p = new PNG({ width: 4, height: 2 });
    for (let i = 0; i < 8; i++) p.data.set([i % 2 ? 200 : 100, 0, 0, 255], i * 4);
    const small = shrink(p, 2);
    expect([small.width, small.height, small.data[0]]).toEqual([2, 1, 150]);
    const sheet = assemble([[small, small], [small]], 5);
    expect([sheet.width, sheet.height]).toEqual([8, 6]);
    expect(sheet.data[6 * 4]).toBe(150);
  });
});
