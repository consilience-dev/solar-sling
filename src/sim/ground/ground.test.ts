import { describe, expect, it } from 'vitest';
import { findBody } from '../voyage';
import {
  buildTile,
  directionOf,
  Ground,
  groundFor,
  heightOn,
  TILE,
  type TileId,
  tileTriangles,
  unpackHeights,
  WORLD_GROUNDS,
} from './index';

const world = WORLD_GROUNDS['proxima-b']!;
const ground = new Ground({ ...world, maps: [] });
const sun = [0, 0, 1];
const side = TILE.steps + 1;
const build = (id: TileId) => buildTile(ground, world.paint, id, sun);

/** A point of a piece from the planet's middle, m, `parent` as the coarser piece shows it. */
function point(t: ReturnType<typeof build>, i: number, j: number, parent = false): number[] {
  const n = 3 * (j * side + i);
  return [0, 1, 2].map((k) => t.middle[k]! + t.place[n + k]! + (parent ? t.toParent[n + k]! : 0));
}
const apart = (a: number[], b: number[]) =>
  Math.sqrt(a.reduce((sum, x, k) => sum + (x - b[k]!) * (x - b[k]!), 0));

describe('the ground of a planet', () => {
  it('is the same every time, and has no steps in it', () => {
    const d: [number, number, number] = [0, 0, 0];
    let last: number | null = null;
    for (let i = 0; i < 400; i++) {
      directionOf(4, 0.2 + i * 1e-7, 0.3, d);
      const h = ground.height(...d);
      expect(ground.height(...d)).toBe(h);
      // Half a metre along, the ground rises by no more than a wall.
      if (last !== null) expect(Math.abs(h - last)).toBeLessThan(2.5);
      last = h;
    }
  });

  it('changes little when it is asked about more coarsely', () => {
    const d: [number, number, number] = [0, 0, 0];
    directionOf(2, 0.31, -0.42, d);
    expect(Math.abs(ground.height(...d, 1) - ground.height(...d, 40))).toBeLessThan(60);
  });
});

describe('a piece of ground', () => {
  const id: TileId = { face: 4, level: 9, x: 300, y: 210 };

  it('meets its neighbour point for point', () => {
    const a = build(id);
    const b = build({ ...id, x: id.x + 1 });
    for (let j = 0; j < side; j += 7)
      expect(apart(point(a, side - 1, j), point(b, 0, j))).toBeLessThan(0.02);
  });

  it('can lie down on its parent, so that nothing jumps when one takes over from the other', () => {
    const parent = build({ face: 4, level: 8, x: id.x >> 1, y: id.y >> 1 });
    const child = build(id);
    const half = TILE.steps / 2;
    const [ox, oy] = [(id.x & 1) * half, (id.y & 1) * half];
    for (let j = 0; j < side; j += 2)
      for (let i = 0; i < side; i += 6)
        expect(apart(point(child, i, j, true), point(parent, ox + i / 2, oy + j / 2))).toBeLessThan(
          0.02,
        );
  });

  it('is seen from outside, and stands on the planet', () => {
    const t = build(id);
    const list = tileTriangles();
    for (let k = 0; k < TILE.steps * TILE.steps * 6; k += 3 * 97) {
      const [a, b, c] = [list[k]!, list[k + 1]!, list[k + 2]!].map((n) =>
        point(t, n % side, Math.floor(n / side)),
      ) as [number[], number[], number[]];
      const u = b.map((x, i) => x - a[i]!);
      const v = c.map((x, i) => x - a[i]!);
      const out =
        (u[1]! * v[2]! - u[2]! * v[1]!) * a[0]! +
        (u[2]! * v[0]! - u[0]! * v[2]!) * a[1]! +
        (u[0]! * v[1]! - u[1]! * v[0]!) * a[2]!;
      expect(out).toBeGreaterThan(0);
    }
    expect(Math.max(...list)).toBe(side * side + 4 * side - 1);
    expect(t.high).toBeGreaterThan(t.low);
  });
});

describe('a height map from its file', () => {
  it('comes back as it was packed, and runs on round the planet', () => {
    const heights = [5, 9, -300, 40, 2000, 2001, 7, -8];
    const [columns, rows] = [4, 2];
    const at = (c: number, r: number) => (c < 0 || r < 0 ? 0 : heights[r * columns + c]!);
    const bytes = new Uint8Array(16);
    heights.forEach((h, i) => {
      const [c, r] = [i % columns, Math.floor(i / columns)];
      const off = h - (at(c - 1, r) + at(c, r - 1) - at(c - 1, r - 1));
      const z = ((off << 1) ^ (off >> 31)) & 0xffff;
      bytes[i] = z & 255;
      bytes[i + 8] = z >> 8;
    });
    const head = { columns, rows, west: -135, north: 45, step: 90, unit: 1 };
    const map = unpackHeights(bytes, head);
    expect([...map.heights]).toEqual(heights);
    const out = { h: 0, east: 0, north: 0 };
    const h = heightOn(map, -180, 0, out);
    expect(heightOn(map, 180, 0, out)).toBe(h);
    expect(() => unpackHeights(bytes.slice(1), head)).toThrow();
  });
});

describe('a measured mountain', () => {
  // A ridge 4 km high and 6 km wide on a map with a height every 100 m, in the middle of a plain.
  const radius = 3.39e6;
  const step = 100 / ((Math.PI / 180) * radius);
  const [columns, rows] = [400, 400];
  const heights = new Int16Array(columns * rows);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < columns; i++) {
      const d = (i - 200) / 30;
      heights[j * columns + i] = Math.round(4000 / (1 + d * d));
    }
  const plain = {
    ...{ west: -179.5, north: 89.5, step: 1, columns: 360, rows: 180, unit: 1 },
    heights: new Int16Array(360 * 180),
  };
  const ridge = { west: -200 * step, north: 200 * step, step, columns, rows, heights, unit: 1 };
  const bare = { plains: 0, slopes: 0, craters: 0, gullies: 0, layers: 0, lands: null };
  const mars = new Ground({ ...bare, radius, seed: 1, maps: [plain, ridge] });
  const at = (metres: number, cell: number) => {
    const a = metres / radius;
    return mars.height(Math.sin(a), 0, Math.cos(a), cell);
  };

  it('has its shape from afar already, and only gets sharper on the way down', () => {
    expect(at(0, 1)).toBeGreaterThan(3950);
    for (const cell of [10, 100, 400, 800]) {
      expect(Math.abs(at(0, cell) - at(0, 1))).toBeLessThan(450);
      expect(Math.abs(at(6000, cell) - at(6000, 1))).toBeLessThan(200);
    }
    // Without the smaller copies of the map it was not there at all from as far as this.
    expect(at(0, 1100)).toBeGreaterThan(3000);
  });

  it('ends at the edge of its map without a wall', () => {
    let last = at(12_000, 1);
    for (let d = 12_050; d < 21_000; d += 50) {
      const h = at(d, 1);
      expect(Math.abs(h - last)).toBeLessThan(25);
      last = h;
    }
    expect(last).toBeCloseTo(0, 3);
  });
});

describe('the ridges of a cracked moon', () => {
  it('have slopes that loose ice can hold, and no cliff where two meet or where one ends', () => {
    // They once cut each other off, and a bent one lost a side at the edge of its cell: walls of up to 90 m.
    const spec = groundFor(findBody('europa').body)!;
    const moon = new Ground({ ...spec, maps: [], craters: 0, gullies: 0, layers: 0 });
    let steepest = 0;
    for (let row = 0; row < 12; row++) {
      const y = 0.17 + row * 1.3e-3;
      const flat = Math.sqrt(1 - y * y);
      const at = (turn: number) => moon.height(flat * Math.sin(turn), y, flat * Math.cos(turn), 4);
      let last = at(0);
      for (let i = 1; i < 4000; i++) {
        const h = at((i * 12) / spec.radius);
        steepest = Math.max(steepest, Math.abs(h - last) / 12);
        last = h;
      }
    }
    expect(steepest).toBeLessThan(1);
  });
});

describe('small things on wide ones', () => {
  it('a crater or a gully never lifts the hill it lies on', () => {
    // The hills of kilometres once shrank on the rim of every small crater, which left towers of up to 58 m there.
    for (const id of ['mars', 'proxima-b', 'moon']) {
      const spec = WORLD_GROUNDS[id]!;
      const planet = new Ground({ ...spec, maps: [] });
      let steepest = 0;
      for (let i = 0; i < 30_000; i++) {
        const a = i * 5.4e-5;
        const [y, flat] = [Math.sin(0.053), Math.cos(0.053)];
        const at = (turn: number) =>
          planet.height(flat * Math.sin(turn), y, flat * Math.cos(turn), 0.6);
        steepest = Math.max(steepest, Math.abs(at(a) - at(a + 2 / spec.radius)) / 2);
      }
      expect(steepest, id).toBeLessThan(4);
    }
  });
});
