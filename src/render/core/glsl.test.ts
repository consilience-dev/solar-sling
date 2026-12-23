import { describe, expect, it } from 'vitest';
import { resolveIncludes } from './glsl';

describe('resolveIncludes', () => {
  it('expands nested includes in place', () => {
    const out = resolveIncludes('a\n  #include <x> // why\nb', {
      x: 'x1\n#include <y>\nx2',
      y: 'Y',
    });
    expect(out).toBe('a\nx1\nY\nx2\nb');
  });
  it('pastes a shared dependency once', () => {
    const out = resolveIncludes('#include <a>\n#include <b>\n#include <n>', {
      a: '#include <n>\nA',
      b: '#include <n>\nB',
      n: 'NOISE',
    });
    expect(out.match(/NOISE/g)).toHaveLength(1);
    expect(out.indexOf('NOISE')).toBeLessThan(out.indexOf('A'));
  });
  it('reports cycles and unknown chunks by name', () => {
    expect(() => resolveIncludes('#include <a>', { a: '#include <b>', b: '#include <a>' })).toThrow(
      'a -> b -> a',
    );
    expect(() => resolveIncludes('#include <a>', { a: '#include <zz>' })).toThrow('<zz> (in <a>)');
    expect(() => resolveIncludes('#include <toString>', {})).toThrow('Unknown');
  });
  it('leaves commented-out includes and $ patterns alone', () => {
    expect(resolveIncludes('// #include <a>', {})).toBe('// #include <a>');
    expect(resolveIncludes('#include <a>', { a: "$& $1 $'" })).toBe("$& $1 $'");
  });
});
