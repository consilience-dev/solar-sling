import { describe, expect, it } from 'vitest';
import { findExternalUrls } from './dist-rules.mjs';

describe('findExternalUrls', () => {
  it('finds fetchable URLs in code, markup and styles', () => {
    expect(findExternalUrls('fetch("https://a.example/x.png")')).toEqual([
      'https://a.example/x.png',
    ]);
    expect(findExternalUrls('<img src="http://a.example/i">')).toHaveLength(1);
    expect(findExternalUrls('@import url(https://a.example/f.css);')).toHaveLength(1);
  });
  it('ignores licence headers, comments and XML namespaces', () => {
    expect(findExternalUrls('/*! MIT https://a.example */x')).toEqual([]);
    expect(findExternalUrls('<!-- https://a.example -->')).toEqual([]);
    expect(findExternalUrls('`float a;\n// see https://a.example\n`')).toEqual([]);
    expect(findExternalUrls('"http://www.w3.org/1999/xhtml"')).toEqual([]);
    const advice = '"https://github.com/mrdoob/three.js/issues/32012"';
    expect(findExternalUrls(advice)).toEqual([]);
  });
  it('still sees a URL on the line after a comment', () => {
    expect(findExternalUrls('// note\nfetch("https://a.example")')).toHaveLength(1);
  });
});
