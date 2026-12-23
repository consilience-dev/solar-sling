import { describe, expect, it } from 'vitest';
import { ARCHETYPE_IDS, type ArchetypeId } from '@/contracts';
import { flightOf } from './flight';
import { isSolid } from './system-paint';

/** Half the width of the drawn line, with its dark edge. */
const HALF = 0.065;
/** Flat disks and shells of gas, which a flight may cross. The holes inside them are checked by size. */
const GAS: Partial<Record<ArchetypeId, readonly (readonly [number, number, number])[]>> = {
  blackHole: [[0, 0, 0.36]],
  sgrA: [[0, 0.02, 0.38]],
  binaryBlackHole: [
    [0.58, -0.42, 0.17],
    [-0.54, 0.32, 0.2],
  ],
  supernovaRemnant: [[0, 0, 0.075]],
};

describe('flight paths', () => {
  it.each(ARCHETYPE_IDS)('%s: stays clear of everything it could burn on', (id) => {
    const path = flightOf(id);
    const hits: string[] = [];
    for (let i = 1; i < path.length; i++) {
      const [ax, ay] = path[i - 1]!;
      const [bx, by] = path[i]!;
      const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 0.02);
      for (let k = 0; k <= n; k++) {
        const x = ax + ((bx - ax) * k) / n;
        const y = ay + ((by - ay) * k) / n;
        for (let a = 0; a < 8; a++) {
          const [px, py] = [
            x + HALF * Math.cos((a * Math.PI) / 4),
            y + HALF * Math.sin((a * Math.PI) / 4),
          ];
          const hit = GAS[id]
            ? GAS[id].some(([hx, hy, r]) => Math.hypot(px - hx, py - hy) < r)
            : isSolid(id, px, py);
          if (hit) hits.push(`${px.toFixed(2)},${py.toFixed(2)}`);
        }
      }
    }
    expect([...new Set(hits)].slice(0, 8)).toEqual([]);
  });

  it.each(ARCHETYPE_IDS)('%s: bends smoothly, inside the picture, and leaves it', (id) => {
    const path = flightOf(id);
    for (const [x, y] of path) {
      expect(Math.abs(x)).toBeLessThanOrEqual(1.45);
      expect(Math.abs(y)).toBeLessThanOrEqual(1.06);
    }
    const way = path.slice(1).map(([x, y], i) => Math.atan2(y - path[i]![1], x - path[i]![0]));
    for (let i = 1; i < way.length; i++) {
      expect(Math.cos(way[i]! - way[i - 1]!), `point ${i}`).toBeGreaterThan(0.97);
    }
    // Only the kiosk and the Diner are places to stop.
    if (id !== 'outpost' && id !== 'sgrA') expect(Math.abs(path.at(-1)![0])).toBeGreaterThan(1);
  });
});
