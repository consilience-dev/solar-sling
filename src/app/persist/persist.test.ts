import { describe, expect, it } from 'vitest';
import { decodeSaveCode, encodeSaveCode, KeyStore, load, type SlotDef, save, unwrap } from '.';
import { fillFrom } from './shape';
import { FakeStorage } from './test-kit';

const PREFIX = 'solar-sling:v1:';

/** A slot in its third shape: first a bare number, then `{ points }`, now `{ score, name }`. */
const slot: SlotDef<{ score: number; name: string }> = {
  key: 'thing',
  version: 3,
  migrations: {
    1: (d) => ({ points: d }),
    2: (d) => ({ score: (d as { points: number }).points, name: 'old' }),
  },
  fallback: () => ({ score: 0, name: 'new' }),
  parse: (d) =>
    typeof (d as { score: unknown }).score === 'number'
      ? (d as { score: number; name: string })
      : undefined,
};

describe('KeyStore', () => {
  it('keeps values in the browser under the game prefix', () => {
    const web = new FakeStorage();
    new KeyStore(() => web).write('a', 'one');
    expect([...web.items]).toEqual([[`${PREFIX}a`, 'one']]);
    const again = new KeyStore(() => web);
    expect(again.read('a')).toBe('one');
    expect(again.isPersistent).toBe(true);
    again.remove('a');
    expect(web.items.size).toBe(0);
  });

  it.each<[string, () => FakeStorage | null]>([
    ['is missing', () => null],
    [
      'throws when touched',
      () => {
        throw new Error('SecurityError');
      },
    ],
    [
      'throws on every call',
      () => {
        const web = new FakeStorage();
        web.broken = 'all';
        return web;
      },
    ],
  ])('works from memory when storage %s', (_, open) => {
    const store = new KeyStore(open);
    expect(store.isPersistent).toBe(false);
    expect(store.read('a')).toBeNull();
    store.write('a', 'one');
    expect(store.read('a')).toBe('one');
    store.remove('a');
    expect(store.read('a')).toBeNull();
  });

  it('prefers a value the browser refused over the older one it still holds', () => {
    const web = new FakeStorage();
    const store = new KeyStore(() => web);
    store.write('a', 'old');
    web.broken = 'writes';
    store.write('a', 'new');
    expect(store.read('a')).toBe('new');
    expect(store.isPersistent).toBe(false);
    store.remove('a');
    expect(store.read('a')).toBeNull();
    web.broken = 'none';
    store.write('a', 'newer');
    expect(store.isPersistent).toBe(true);
    expect(web.items.get(`${PREFIX}a`)).toBe('newer');
  });

  it('never fills the browser with more than 200 kB, and counts only its own keys', () => {
    const web = new FakeStorage();
    web.items.set('another app', 'x'.repeat(500_000));
    const store = new KeyStore(() => web);
    store.write('a', 'x'.repeat(150_000));
    expect(store.isPersistent).toBe(true);
    store.write('b', 'y'.repeat(60_000));
    expect(store.isPersistent).toBe(false);
    expect(web.items.has(`${PREFIX}b`)).toBe(false);
    expect(store.read('b')).toHaveLength(60_000);
    store.write('a', 'x'.repeat(160_000));
    expect(web.items.get(`${PREFIX}a`)).toHaveLength(160_000);
  });
});

describe('slots', () => {
  it('brings data from every older version up to date', () => {
    expect(unwrap(slot, { v: 1, d: 7 })).toEqual({ score: 7, name: 'old' });
    expect(unwrap(slot, { v: 2, d: { points: 8 } })).toEqual({ score: 8, name: 'old' });
    expect(unwrap(slot, { v: 3, d: { score: 9, name: 'x' } })).toEqual({ score: 9, name: 'x' });
  });

  it.each([
    ['cut-off JSON', '{"v":3,"d":{"sco'],
    ['no envelope', '[1,2]'],
    ['null', 'null'],
    ['a newer version', '{"v":4,"d":{"score":1}}'],
    ['a version that never existed', '{"v":-1,"d":{}}'],
    ['data that fails the check', '{"v":3,"d":{"score":"lots"}}'],
    ['data that crashes a migration', '{"v":2,"d":null}'],
  ])('resets only the damaged key after %s', (_, text) => {
    const web = new FakeStorage();
    web.items.set(`${PREFIX}thing`, text);
    web.items.set(`${PREFIX}other`, 'fine');
    const store = new KeyStore(() => web);
    expect(load(store, slot)).toEqual(slot.fallback());
    expect([...web.items.keys()]).toEqual([`${PREFIX}other`]);
  });

  it('reads back what it saved', () => {
    const store = new KeyStore(() => new FakeStorage());
    save(store, slot, { score: 3, name: 'z' });
    expect(load(store, slot)).toEqual({ score: 3, name: 'z' });
  });
});

describe('fillFrom', () => {
  it('adds fields that did not exist yet, at any depth, and keeps unknown ones', () => {
    const template = { a: 1, in: { b: 'x', c: [] as number[] }, offer: null };
    expect(fillFrom(template, { in: { b: 'y', extra: 1 } })).toEqual({
      a: 1,
      in: { b: 'y', c: [], extra: 1 },
      offer: null,
    });
  });

  it('rejects a field of the wrong type', () => {
    expect(fillFrom({ a: 1 }, { a: null })).toBeUndefined();
    expect(fillFrom({ a: { b: 1 } }, { a: [] })).toBeUndefined();
    expect(fillFrom({ a: [] }, { a: {} })).toBeUndefined();
  });
});

describe('save codes', () => {
  const slots = { a: { v: 1, d: 'Zib’s 🍔'.repeat(400) }, b: { v: 2, d: [1, 2.5, null] } };

  it('unpacks to what was packed, and is shorter', async () => {
    const code = await encodeSaveCode(slots);
    expect(code).toMatch(/^SLING1\.[a-z0-9]+\.[\w-]+$/);
    expect(code.length).toBeLessThan(JSON.stringify(slots).length / 4);
    expect(await decodeSaveCode(code)).toEqual(slots);
    expect(await decodeSaveCode(`  ${code.slice(0, 20)}\n${code.slice(20)} `)).toEqual(slots);
  });

  it('refuses anything damaged', async () => {
    const code = await encodeSaveCode(slots);
    const middle = code.length >> 1;
    const swapped = code[middle] === 'A' ? 'B' : 'A';
    for (const bad of [
      '',
      'hello',
      code.slice(0, -1),
      code.slice(0, middle) + swapped + code.slice(middle + 1),
      code.replace('SLING1', 'SLING2'),
      `${code}.x`,
    ])
      expect(await decodeSaveCode(bad)).toBeNull();
  });

  it('refuses a small code that unpacks to something huge', async () => {
    const bomb = await encodeSaveCode({ a: 'x'.repeat(2_000_000) });
    expect(bomb.length).toBeLessThan(5000);
    expect(await decodeSaveCode(bomb)).toBeNull();
  });
});
