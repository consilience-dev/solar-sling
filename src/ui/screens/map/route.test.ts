import { describe, expect, it } from 'vitest';
import type { GalaxyMap, RunState } from '@/contracts';
import { asinh } from '@/core';
import { createMockStore } from '../../mock';
import { layoutChart } from './layout';
import { MAP_PREVIEWS, previewGalaxy } from './previews';
import {
  bearingText,
  isCharted,
  legRations,
  marginOf,
  pathTaken,
  routesFrom,
  scheduleOf,
  steerText,
  suggestedRoute,
} from './route';

function scene(id: string): { map: GalaxyMap; run: RunState; closed: number[] } {
  const store = createMockStore();
  MAP_PREVIEWS[id]!(store);
  const { map, run, closedNodes } = store.data.value as typeof store.data.value & {
    closedNodes?: number[];
  };
  return { map: map!, run: run!, closed: closedNodes ?? [] };
}

describe('cost preview (07-economy §2)', () => {
  // A leg flown at par is made to cost one ration. The plan rounds these to 1.35, 2.0, 2.7 and 0.74: legLy = tau* · sinh(par).
  const tau = 1090;
  const par = 3;
  const leg = tau * Math.sinh(par);

  it.each([
    [0, 1],
    [-0.3, 1.35],
    [-0.7, 2.03],
    [-1, 2.76],
    [0.3, 0.74],
  ])('at par %f costs %f rations', (diff, rations) => {
    expect(legRations(leg, par + diff, tau, 1)).toBeCloseTo(rations, 2);
  });
  it('matches a hand-worked leg', () => {
    // sinh w = 2 means 2 light-years for every ship-year: 4,360 ly take 2,180 years, two rations.
    expect(legRations(4360, asinh(2), 1090, 1)).toBeCloseTo(2, 9);
    expect(legRations(4360, asinh(2), 1090, 1.25)).toBeCloseTo(2.5, 9);
  });
  it('charges a tow only for an exit that points too far off', () => {
    const { map, run } = scene('map-mid');
    const [plain] = routesFrom(map, { ...run, exitBearing: 1.3 });
    const [towed] = routesFrom(map, { ...run, exitBearing: -1.4 });
    expect(plain!.tow).toBe(0);
    expect(towed!.cost - plain!.cost).toBeCloseTo(0.75 * run.stats.hungerMul, 9);
    expect(towed!.left).toBeCloseTo(run.res.snacks - towed!.cost, 9);
  });
  it('grades what is left', () => {
    expect([2, 1, 0.3, 0, -1].map(marginOf)).toEqual(['good', 'tight', 'thin', 'starve', 'starve']);
  });
});

describe('routes', () => {
  it('lists every way on from here, west to east, closed ones included', () => {
    const { map, run, closed } = scene('map-mid');
    const routes = routesFrom(map, run, closed);
    const ends = map.edges.filter((e) => e.from === run.nodeId).map((e) => e.to);
    expect(new Set(routes.map((r) => r.node.id))).toEqual(new Set(ends));
    expect(routes.filter((r) => r.closed).map((r) => r.node.id)).toEqual(closed);
    const sides = routes.map((r) => r.node.lateral);
    expect(sides).toEqual([...sides].sort((a, b) => a - b));
  });
  it('starts on the lifeline, else on the open route nearest the heading', () => {
    const { map, run, closed } = scene('map-mid');
    expect(suggestedRoute(routesFrom(map, run, closed), 0)!.node.lifeline).toBe(true);
    const home = scene('map');
    const routes = routesFrom(home.map, home.run);
    expect(suggestedRoute(routes, -1)).toBe(routes[0]);
    expect(suggestedRoute(routes, 1)).toBe(routes.at(-1));
    const shut = routesFrom(home.map, home.run, [routes[0]!.node.id]);
    expect(suggestedRoute(shut, -1)).toBe(shut[1]);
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
  it('compares speed with par for the leg ahead', () => {
    const { map, run } = scene('map');
    const state = (w: number) => scheduleOf(map, { ...run, w }).state;
    expect([0.4, 0.55, 0.7].map(state)).toEqual(['behind', 'on', 'ahead']);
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
