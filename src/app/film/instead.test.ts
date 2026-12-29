import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { instead } from './instead';

describe('files kept under another name', () => {
  const asked: string[] = [];
  const read = (async (what: string | Request) => {
    const url = what instanceof Request ? what.url : String(what);
    asked.push(url);
    return new Response(url.endsWith('.gz.bin') ? gzipSync('packed') : 'plain');
  }) as typeof fetch;
  const get = instead(read, 'https://a.test/film/', {
    'mira/head.bin': 'inside/head.bin',
    'mira/worn.bin': 'mira/worn.gz.bin',
  });

  it('reads the one file that two engines share', async () => {
    expect(await (await get('https://a.test/film/mira/head.bin')).text()).toBe('plain');
    expect(asked.at(-1)).toBe('https://a.test/film/inside/head.bin');
  });
  it('unpacks what is packed, also for a Request', async () => {
    const answer = await get(new Request('https://a.test/film/mira/worn.bin'));
    expect(await answer.text()).toBe('packed');
  });
  it('leaves everything else alone', async () => {
    await get('film.json');
    expect(asked.at(-1)).toBe('film.json');
  });
});
