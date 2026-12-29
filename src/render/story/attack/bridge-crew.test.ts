import { describe, expect, it } from 'vitest';
import { readMoves, readPerson } from './bridge-crew';

describe('the people on the bridge', () => {
  it('reads how each of them moves, one after another', () => {
    const list = {
      from: -0.5,
      fps: 20,
      people: [
        { who: 'a', bones: 1, poses: 2 },
        { who: 'b', bones: 2, poses: 1 },
      ],
    };
    let text = JSON.stringify(list);
    while ((text.length + 4) % 4) text += ' ';
    const file = new ArrayBuffer(4 + text.length + 48 * 2);
    new DataView(file).setUint32(0, text.length, true);
    new Uint8Array(file, 4).set(new TextEncoder().encode(text));
    new Uint16Array(file, 4 + text.length).set(Array.from({ length: 48 }, (_, i) => i));
    const { people, fps, from } = readMoves(file);
    expect([from, fps]).toEqual([-0.5, 20]);
    expect(people.map((p) => [p.data.length, p.data[0]])).toEqual([
      [24, 0],
      [24, 24],
    ]);
  });
  it('finds the points, their bones and the corners of a person', () => {
    const file = new ArrayBuffer(36 * 3 + 6);
    new Int16Array(file, 0, 12).set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    new Uint8Array(file, 24 + 24, 12).fill(7);
    new Uint16Array(file, 36 * 3, 3).set([2, 1, 0]);
    const g = readPerson(file, 3, 1);
    expect([g.getAttribute('position').getX(1), g.getAttribute('aWide').getX(2)]).toEqual([5, 12]);
    expect(g.getAttribute('aBones').getX(0)).toBe(7);
    expect(Array.from(g.index!.array)).toEqual([2, 1, 0]);
  });
});
