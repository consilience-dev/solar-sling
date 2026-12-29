import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { type PartName, readShip } from './read';

/** Corners that are drawn at once near by: seven ships of the most costly kind have to fit beside the Titan. */
const MOST = { hull: 50_000, room: 45_000, mid: 12_500, far: 3000 };

describe.each(['drop', 'ray'])('%s', (kind) => {
  const file = readFileSync(join(import.meta.dirname, `${kind}.bin`));
  const { head, geometry } = readShip(new Uint8Array(file).buffer);
  const names = Object.keys(geometry) as PartName[];

  it('has all its parts, whole and light enough', () => {
    expect(names.sort()).toEqual([
      'engine',
      'far',
      'glass',
      'hull',
      'legs',
      'mid',
      'pilot',
      'room',
    ]);
    for (const name of names) {
      const g = geometry[name];
      const corners = g.getAttribute('position').count;
      const order = g.getIndex()!;
      expect(order.count % 3, name).toBe(0);
      let last = 0;
      for (let i = 0; i < order.count; i++) last = Math.max(last, order.getX(i));
      expect(last, name).toBe(corners - 1);
    }
    for (const [name, most] of Object.entries(MOST))
      expect(geometry[name as PartName].getIndex()!.count / 3, name).toBeLessThan(most);
  });

  it('is the same on both sides, and keeps its room inside its hull', () => {
    const reach = (name: PartName, axis: 0 | 1 | 2) => {
      const at = geometry[name].getAttribute('position');
      let [low, high] = [9, -9];
      for (let i = 0; i < at.count; i++) {
        low = Math.min(low, at.getComponent(i, axis));
        high = Math.max(high, at.getComponent(i, axis));
      }
      return [low * head.reach, high * head.reach] as const;
    };
    const [left, right] = reach('hull', 0);
    expect(left).toBeCloseTo(-right, 2);
    // The bottom of the hull is below everything that is in it. That was not so once: the floor came through.
    expect(reach('hull', 1)[0]).toBeLessThan(reach('room', 1)[0]);
    expect(head.ground).toBeLessThan(reach('hull', 1)[0]);
    for (const [x, , z] of head.nozzles) {
      expect(x).toBeLessThan(right);
      // The fire starts at the end of the hull, or a hand behind it.
      expect(Math.abs(z - reach('hull', 2)[1])).toBeLessThan(0.6);
    }
  });
});
