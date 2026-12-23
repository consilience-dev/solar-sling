import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { BodyState } from '@/contracts';
import { bodyState } from './bodies';
import { fxSunlike as spec } from './fixtures';
import { hash } from './state';
import { fly, launch, only, swingTape } from './test-kit';

/** Press and release ticks of three swings, found by a search over tap times. */
const GOLDEN_SWINGS = [
  [1281, 1633],
  [1921, 2305],
  [2831, 3233],
] as const;

it('golden path: three swings through fxSunlike, leaving coreward and faster', () => {
  const s = launch(spec, 0);
  const wIn = s.w;
  const path: Array<[number, number]> = [];
  const tape = swingTape(GOLDEN_SWINGS);
  const log = fly(s, 20_000, (q) => {
    path.push([q.x, q.y]);
    return tape(q);
  });
  const swings = only(log, 'tetherRelease').map((l) => l.event);
  drawPath(path, only(log, 'tetherEngage'), only(log, 'tetherRelease'));

  expect(s.outcome).toBe('exited');
  expect(swings.map((e) => e.body)).toEqual([3, 1, 4]);
  for (const swing of swings) expect(swing.dw).toBeGreaterThan(0.03);
  expect(s.w - wIn).toBeGreaterThan(0.2);
  expect(Math.abs(s.exitBearing)).toBeLessThan(0.2);
  expect(s.damageTaken).toBe(0);
  expect(
    only(log, 'pickup')
      .map((l) => l.event.id)
      .sort((a, b) => a - b),
  ).toEqual([0, 1, 2, 8, 10]);
  expect(s.w).toBeCloseTo(1.546031037, 8);
  expect(hash(s)).toBe(442016872);
  console.log(
    `golden path: w ${wIn} to ${s.w.toFixed(4)}, bearing ${s.exitBearing.toFixed(4)}, ` +
      `${s.t.toFixed(1)} s, swings ${swings.map((e) => `+${e.dw.toFixed(3)} ${e.quality}`).join(', ')}`,
  );
});

type Mark = { tick: number };

/** Writes out/transit/golden.svg for reviewers. Green dots: grab. Red dots: let go. */
function drawPath(path: Array<[number, number]>, grabs: Mark[], drops: Mark[]): void {
  const R = spec.radius;
  const at: BodyState = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };
  const circle = (x: number, y: number, r: number, style: string) =>
    `<circle cx="${x.toFixed(1)}" cy="${(-y).toFixed(1)}" r="${r}" ${style}/>`;
  const parts = [circle(0, 0, R, 'fill="#0b1020" stroke="#445"')];
  for (const b of spec.bodies) {
    if (b.parent < 0 && b.orbit) {
      parts.push(circle(0, 0, b.orbit.a, 'fill="none" stroke="#2a3350"'));
    }
  }
  bodyState(spec, 0, 0, at);
  parts.push(circle(at.x, at.y, spec.bodies[0]!.radius, 'fill="#fc6"'));
  grabs.forEach((grab, i) => {
    const drop = drops[i]!;
    const body = [3, 1, 4][i]!;
    for (const [tick, opacity] of [
      [grab.tick, 0.5],
      [drop.tick, 1],
    ] as const) {
      bodyState(spec, body, tick / 120, at);
      const ring = spec.bodies[body]!.anchor!.ringRadius;
      parts.push(circle(at.x, at.y, at.radius, `fill="#8cf" opacity="${opacity}"`));
      parts.push(circle(at.x, at.y, ring, `fill="none" stroke="#8cf" opacity="${opacity / 2}"`));
    }
  });
  const line = path
    .filter((_, i) => i % 6 === 0)
    .map(([x, y]) => `${x.toFixed(1)},${(-y).toFixed(1)}`)
    .join(' ');
  parts.push(`<polyline points="${line}" fill="none" stroke="#fff" stroke-width="2"/>`);
  for (const g of grabs) parts.push(circle(...path[g.tick]!, 4, 'fill="#5f8"'));
  for (const d of drops) parts.push(circle(...path[d.tick]!, 4, 'fill="#f55"'));
  mkdirSync('out/transit', { recursive: true });
  const box = `${-R} ${-R} ${2 * R} ${2 * R}`;
  writeFileSync(
    'out/transit/golden.svg',
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" width="900">${parts.join('')}</svg>\n`,
  );
}
