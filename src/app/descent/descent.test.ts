import { describe, expect, it } from 'vitest';
import { ground, voyage } from '@/sim';
import { PLANET, ROUTE, storySystem } from './world';

voyage.SYSTEMS.push(storySystem());
const { body } = voyage.findBody(PLANET);
const made = ground.groundFor(body)!;
const land = new ground.Ground({ ...made, maps: [] });
const grounds = () => land;

function flyDown(steps: number) {
  const { place, toward } = voyage.startOf(ROUTE, body.radius);
  const ship = voyage.createVoyage(PLANET, grounds, ROUTE.high, voyage.placeOf(place), toward);
  ship.v = [ship.nose[0] * 1000, ship.nose[1] * 1000, ship.nose[2] * 1000];
  const glide = voyage.beginGlide(ROUTE);
  let least = Infinity;
  let jump = 0;
  let last = ship.height;
  for (let i = 0; !glide.isDone && i < steps; i++) {
    voyage.stepGlide(ship, glide, grounds, 1 / 60);
    least = Math.min(least, ship.height);
    // The first second brings the ship on its way.
    if (i > 60) jump = Math.max(jump, Math.abs(ship.height - last) / Math.max(last, 200));
    last = ship.height;
  }
  return { ship, glide, least, jump };
}

describe('the way down from orbit', () => {
  it('goes from space into the valley in one curve, and never into the ground', () => {
    const { ship, glide, least, jump } = flyDown(60 * 300);
    expect(glide.isDone).toBe(true);
    expect(least).toBeGreaterThan(ROUTE.end * 0.3);
    expect(ship.height).toBeLessThan(1000);
    // No picture shows the ground much nearer than the one before it.
    expect(jump).toBeLessThan(0.12);
  });
  it('is the same every time', () => {
    expect(flyDown(4000).ship.at).toEqual(flyDown(4000).ship.at);
  });
});

/** Heights at places all over a ball, folded into two numbers. */
function sumOf(ball: ground.Ground): string {
  let [sum, fold, x] = [0, 0, 0.123];
  for (let i = 0; i < 4000; i++) {
    x = x * 3.9 * (1 - x);
    const p = [2 * x - 1.01, 2 * ((x * 7919) % 1) - 1.02, 2 * ((x * 104729) % 1) - 1.03] as const;
    const l = Math.sqrt(p[0] ** 2 + p[1] ** 2 + p[2] ** 2);
    const h = ball.height(p[0] / l, p[1] / l, p[2] / l, i % 3 ? 5 : 3000);
    sum += h;
    fold = (fold * 31 + h) % 1e6;
  }
  return `${sum.toFixed(6)} ${fold.toFixed(6)}`;
}

describe('land with valleys and rivers', () => {
  it('leaves the worlds that were there before as they were', () => {
    const now = Object.entries(ground.WORLD_GROUNDS).map(([id, w]) => [
      id,
      sumOf(new ground.Ground({ ...w, maps: [] })),
    ]);
    expect(Object.fromEntries(now)).toEqual(BEFORE);
  });
  it('has no steps in it', () => {
    const d: [number, number, number] = [0, 0, 0];
    let worst = 0;
    for (let line = 0; line < 40; line++) {
      let last: number | null = null;
      for (let i = 0; i < 60; i++) {
        ground.directionOf(line % 6, -0.9 + line * 0.045 + i * 8e-8, 0.31 - line * 0.02, d);
        const h = land.height(...d);
        if (last !== null) worst = Math.max(worst, Math.abs(h - last));
        last = h;
      }
    }
    // Half a metre along, the ground rises by no more than a wall.
    expect(worst).toBeLessThan(2.5);
  });
});

/** Taken from the code as it was before there were valleys. */
const BEFORE: Record<string, string> = {
  mars: '-21844.557165 -516674.102084',
  'proxima-b': '13220263.844476 -269811.081490',
  'proxima-d': '-172701.357874 740978.430289',
  moon: '253636.641013 38446.077065',
  mercury: '20737.913464 -607088.197802',
  phobos: '566541.389182 409834.351085',
};
