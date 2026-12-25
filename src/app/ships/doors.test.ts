import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DOORS, doorOf } from './doors';

/** The page of its own that shows the same thing, and so has the elements that its code looks for. */
const OWN_PAGE = { flight: 'proto', race: 'run', bodies: 'bodies' } as const;

describe('the doors of the test copy', () => {
  it('opens a place from the end of the address, and none for anything else', () => {
    for (const door of DOORS) expect(doorOf(`#${door.id}`)).toBe(door);
    expect(doorOf('')).toBeUndefined();
    expect(doorOf('#elsewhere')).toBeUndefined();
  });

  it.each(DOORS)('gives $id the elements that its own page has', ({ page, parts }) => {
    const html = readFileSync(`${OWN_PAGE[page]}/index.html`, 'utf8');
    expect([...html.matchAll(/<div id="(\w+)"/g)].map((m) => m[1])).toEqual([...parts]);
  });
});
