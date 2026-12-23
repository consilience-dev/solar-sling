import { describe, expect, it } from 'vitest';
import { checkSizes, findProblems } from './dist-files.mjs';

const HEAD =
  '<!DOCTYPE html><html><head><title>T</title><meta name="claude:search" content="A game.">';
const file = (name: string, text: string, bytes = text.length) => ({
  name,
  path: name,
  bytes,
  gzip: bytes,
  text,
});

describe('build checks', () => {
  it('accepts a clean build', () => {
    expect(findProblems([file('index.html', HEAD), file('assets/a.js', 'let a')])).toEqual([]);
  });
  it.each([
    ['source map', file('assets/a.js.map', '{}')],
    ['source map', file('assets/a.js', 'x//# sourceMappingURL=a.js.map')],
    ['external URL', file('assets/a.js', 'fetch("https://a.example")')],
    ['shot files', file('assets/a.js', 'id:"smoke-gradient"')],
    ['absolute path', file('index.html', `${HEAD}<script src="/a.js">`)],
    ['doctype', file('index.html', HEAD.replace('<!DOCTYPE html>', ''))],
    ['claude:search', file('index.html', HEAD.replace('<title>T</title>', ''))],
  ])('names a build with %s', (problem, bad) => {
    expect(findProblems([bad]).join()).toContain(problem);
  });
  it('fails only the limit that is broken', () => {
    const files = [file('a.js', '', 60), file('b.png', '', 50)];
    const rows = checkSizes(files, { files: 2, fileBytes: 60, totalBytes: 100, jsGzipBytes: 60 });
    expect(rows.filter((r) => !r.ok).map((r) => r.check)).toEqual(['total size']);
  });
});
