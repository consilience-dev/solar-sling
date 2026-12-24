import { describe, expect, it } from 'vitest';
import {
  buildTile,
  FOREST,
  forestAt,
  Ground,
  type GroveData,
  groveLevel,
  growGrove,
  TILE,
  tileCell,
  WORLD_GROUNDS,
} from './index';

const world = WORLD_GROUNDS['proxima-b']!;
const ground = new Ground({ ...world, maps: [] });
const spec = world.paint.forest!;
const { radius } = ground.spec;
const level = groveLevel(radius);
const RAD = Math.PI / 180;

const towards = (longitude: number, latitude: number): number[] => [
  Math.cos(latitude * RAD) * Math.sin(longitude * RAD),
  Math.sin(latitude * RAD),
  Math.cos(latitude * RAD) * Math.cos(longitude * RAD),
];
const [longitude, latitude, reach] = spec.glades[0]!;
const glade = towards(longitude, latitude);
/** The star stands right over the glade. */
const sun = glade;
const FACE = 4;
// The glade lies on the face that looks along z: its square there.
const across = 2 ** level;
const home = [glade[0]! / glade[2]!, glade[1]! / glade[2]!].map((t) =>
  Math.floor(((Math.atan(t) / (Math.PI / 4) + 1) / 2) * across),
);
const grow = (dx: number, dy: number, light = sun): GroveData =>
  growGrove(ground, spec, { face: FACE, level, x: home[0]! + dx, y: home[1]! + dy }, light);
const count = (g: GroveData) => g.place.length / 4;
const off = (g: GroveData, i: number) =>
  Math.hypot(
    ...glade.map((d, k) => g.middle[k]! + g.place[4 * i + k]! - d * Math.hypot(...g.middle)),
  );

const flat = { height: 0, slope: 0, gully: 0, noon: 1 };
const wood = (lie: typeof flat, d = towards(longitude, latitude + 0.02)) =>
  forestAt(spec, lie, d[0]!, d[1]!, d[2]!, radius, 6);

describe('the forest', () => {
  const around: GroveData[] = [];
  for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) around.push(grow(x, y));

  it('has the same trees each time, all standing on the ground', () => {
    const one = around.reduce((a, b) => (count(b) > count(a) ? b : a));
    expect(count(one)).toBeGreaterThan(200);
    const again = growGrove(ground, spec, one, sun);
    expect(again.place).toEqual(one.place);
    expect(again.nature).toEqual(one.nature);
    for (let i = 0; i < count(one); i += 17) {
      const foot = one.middle.map((m, k) => m + one.place[4 * i + k]!);
      const far = Math.hypot(...foot);
      const floor =
        radius + ground.height(foot[0]! / far, foot[1]! / far, foot[2]! / far, FOREST.feels);
      expect(Math.abs(far - floor)).toBeLessThan(0.5);
      expect(one.place[4 * i + 3]!).toBeGreaterThan(spec.tall * 0.3);
      expect(one.place[4 * i + 3]!).toBeLessThan(spec.tall * 1.3);
    }
  });

  it('leaves the glade free for a ship, in the middle of a wood', () => {
    let near = 0;
    let round = 0;
    for (const g of around)
      for (let i = 0; i < count(g); i++) {
        const far = off(g, i);
        if (far < reach * (1 - FOREST.glade)) near++;
        else if (far < 2 * reach) round++;
      }
    expect(near).toBe(0);
    expect(round).toBeGreaterThan(300);
  });

  it('is as thick as the colour of the ground says', () => {
    // The finest piece of ground over the same land, a few levels down.
    let trees = 0;
    let room = 0;
    let said = 0;
    let points = 0;
    for (const g of around) {
      trees += count(g);
      room += FOREST.side * FOREST.side;
      const { cover } = buildTile(ground, world.paint, g, sun);
      const side = TILE.steps + 1;
      for (let n = 0; n < side * side; n++) said += cover[4 * n]! / 255;
      points += side * side;
    }
    expect(trees / room).toBeGreaterThan(0.2);
    expect(Math.abs(trees / room - said / points)).toBeLessThan(0.06);
  });

  it('keeps off cliffs, cold heights and the side without sun', () => {
    const places = Array.from({ length: 60 }, (_, i) => towards(longitude + i * 0.4, latitude + 3));
    const most = (lie: typeof flat) => Math.max(...places.map((d) => wood(lie, d)));
    expect(most(flat)).toBeGreaterThan(0.95);
    expect(most({ ...flat, slope: spec.slopes[1] })).toBe(0);
    expect(most({ ...flat, noon: spec.warm[0] })).toBe(0);
    expect(most({ ...flat, height: spec.high })).toBeLessThan(0.6);
    expect(
      count(
        grow(
          0,
          0,
          sun.map((v) => -v),
        ),
      ),
    ).toBe(0);
  });

  it('is cut into squares of a size that a helper grows in a moment', () => {
    const wide = tileCell(radius, level) * TILE.steps;
    expect(wide / FOREST.side).toBeGreaterThan(5);
    expect(wide / FOREST.side).toBeLessThan(12);
  });
});
