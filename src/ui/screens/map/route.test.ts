import { describe, expect, it } from 'vitest';
import type { GalaxyMap, RunState } from '@/contracts';
import { createMockStore } from '../../mock';
import { layoutChart } from './layout';
import { MAP_PREVIEWS, previewGalaxy } from './previews';
import {
  bearingText,
  boostText,
  isCharted,
  medalAt,
  pathTaken,
  redlineOf,
  routesFrom,
  starsOf,
  steerText,
  suggestedRoute,
} from './route';

function scene(id: string): { map: GalaxyMap; run: RunState } {
  const store = createMockStore();
  MAP_PREVIEWS[id]!(store);
  const { map, run } = store.data.value;
  return { map: map!, run: run! };
}

describe('routes', () => {
  it('lists every way on from here, west to east', () => {
    const { map, run } = scene('map-mid');
    const routes = routesFrom(map, run);
    const ends = map.edges.filter((e) => e.from === run.nodeId).map((e) => e.to);
    expect(new Set(routes.map((r) => r.node.id))).toEqual(new Set(ends));
    const sides = routes.map((r) => r.node.lateral);
    expect(sides).toEqual([...sides].sort((a, b) => a - b));
  });
  it('starts on the lifeline, else on the route nearest the heading', () => {
    const { map, run } = scene('map-mid');
    expect(suggestedRoute(routesFrom(map, run), 0)!.node.lifeline).toBe(true);
    const home = scene('map');
    const routes = routesFrom(home.map, home.run);
    expect(suggestedRoute(routes, -1)).toBe(routes[0]);
    expect(suggestedRoute(routes, 1)).toBe(routes.at(-1));
  });
  it('reads medals and stars, and copes with runs that have none', () => {
    const { map, run } = scene('map-mid');
    expect(pathTaken(map, run).map((id) => medalAt(run, id))).toEqual([1, 3, 1, 3, 1, 3]);
    expect(medalAt(run, 9999)).toBe(0);
    expect(starsOf(run)).toBe(12);
    expect(starsOf(createMockStore().data.value.run!)).toBe(0);
  });
  it('gives the speed on offer as a multiple, and none at a kiosk', () => {
    const { nodes } = previewGalaxy();
    const text = (kind: string) => boostText(nodes.find((n) => n.archetype === kind)!);
    const diner = nodes.find((n) => n.archetype === 'sgrA')!;
    expect(boostText({ ...diner, boostFactor: 1 })).toBe('None');
    expect([text('binaryBlackHole'), text('brownDwarf'), text('outpost')]).toEqual([
      '×2.5',
      '×0.5',
      'None',
    ]);
  });
  it('keeps the path in order and once each', () => {
    const { map, run } = scene('map-mid');
    const path = pathTaken(map, run);
    expect(path.map((id) => map.nodes[id]!.layer)).toEqual([0, 1, 2, 3, 4, 5]);
  });
  it('shows details one layer ahead, or everywhere with the scanner', () => {
    const { map, run } = scene('map');
    const layers = (r: RunState) =>
      Math.max(...map.nodes.filter((n) => isCharted(n, r)).map((n) => n.layer));
    expect(layers(run)).toBe(1);
    expect(layers({ ...run, perks: ['scanner'] })).toBe(11);
  });
  it('puts the redline at par for the leg ahead plus the allowed lead, and never past the top speed', () => {
    const { map, run } = scene('map');
    expect(redlineOf(map, run).limit).toBeCloseTo(map.parW[1]! + 0.6, 9);
    const riding = (w: number) => redlineOf(map, { ...run, w }).riding;
    expect([0.6, 1.1, 1.15].map(riding)).toEqual([false, false, true]);
    expect(redlineOf(map, { ...run, layer: map.layers.length - 1 }).limit).toBe(3.6);
  });
  it('names sides the way the pilot sees them', () => {
    expect([0, 0.2, -0.2].map(bearingText)).toEqual([
      'dead ahead',
      '11° to starboard',
      '11° to port',
    ]);
    expect(steerText(0.1, -0.1)).toBe('Steer 11° right from our exit');
    expect(steerText(0.1, 0.1)).toBe('We are already pointing at it');
  });
});

describe('chart layout', () => {
  const frame = { width: 1280, height: 720, coreX: 470, coreY: 60, shipY: 600, halfWidth: 340 };
  const map = previewGalaxy();
  it.each(map.layers.map((_, k) => k))('fits every system on screen from layer %i', (layer) => {
    const { nodes, reach } = layoutChart(map, layer, frame);
    for (const [id, p] of nodes.entries()) {
      expect(Math.abs(p.x - frame.coreX), `node ${id}`).toBeLessThanOrEqual(frame.halfWidth);
      expect(p.y, `node ${id}`).toBeGreaterThanOrEqual(frame.coreY);
      expect(p.y, `node ${id}`).toBeLessThan(frame.height);
    }
    for (let k = 1; k < reach.length; k++) expect(reach[k]!).toBeLessThan(reach[k - 1]!);
  });
  it('puts the ship at the bottom, the next layer well clear of it, and the centre on top', () => {
    const { nodes } = layoutChart(map, 0, frame);
    expect(nodes[0]).toEqual({ x: 470, y: 600 });
    for (const id of map.layers[1]!) expect(600 - nodes[id]!.y).toBeGreaterThan(100);
    expect(nodes.at(-1)).toEqual({ x: 470, y: 60 });
  });
});
