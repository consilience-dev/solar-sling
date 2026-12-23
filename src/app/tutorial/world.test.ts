import { OrthographicCamera, type Scene, type Vector2, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { ShipMode } from '@/contracts';
import type { RenderContext } from '@/render/core/types';
import type { Spot, Subject } from '@/ui/tutorial/model';
import { homeState, sim } from './test-kit';
import { around, transitWorld } from './world';

const WINDOWS = [
  [1280, 720],
  [390, 844],
  [800, 450],
] as const;

/** Swings round the first world for a while and asks where the subject of a stop is in the picture. */
function spotOnTheLine(subject: Subject, width: number, height: number) {
  const s = homeState();
  const input = { anchor: false, steer: 0, boost: false };
  for (let i = 0; i < 5000 && s.tSweep < 4; i++) {
    input.anchor = true;
    sim.step(s, input);
  }
  expect(s.mode).toBe(ShipMode.Tethered);
  let spot: Spot | null = null;
  let ship: Spot | null = null;
  const reader = {
    subject,
    see: (_: unknown, at: Spot | null) => {
      spot = at;
    },
    follow: (at: Spot | null) => {
      ship = at;
    },
  };
  const layer = transitWorld(sim, reader)(s.spec, {} as RenderContext);
  const halfHeight = 60;
  const halfWidth = (halfHeight * width) / height;
  const camera = new OrthographicCamera(-halfWidth, halfWidth, halfHeight, -halfHeight, 0.1, 2000);
  camera.position.set(s.x, s.y, 900);
  camera.updateMatrixWorld();
  layer.update(s, s, { alpha: 1, dt: 0, time: 0 }, []);
  const renderer = { getSize: (out: Vector2) => out.set(width, height) } as WebGLRenderer;
  layer.object.onBeforeRender(renderer, {} as Scene, camera, null!, null!, null!);
  return { s, spot: spot!, ship: ship! as Spot };
}

describe('the light on "let go"', () => {
  it.each(WINDOWS)('holds the ship, its world and the whole arrow at %i x %i', (width, height) => {
    const { s, spot, ship } = spotOnTheLine({ kind: 'release' }, width, height);
    const isLit = (x: number, y: number) =>
      Math.hypot((x - spot.x) * width, (y - spot.y) * height) <= spot.r * height;
    expect(isLit(ship.x, ship.y), 'ship').toBe(true);
    const preview = { w: 0, dw: 0, bearing: 0, wBest: 0, bearingBest: 0 };
    expect(sim.releasePreview(s, preview)).toBe(true);
    // The drawn arrow is 118 pixels long on a picture of 1080 lines, and never less than 62 % of that.
    const length = 118 * Math.max(0.62, height / 1080);
    const x = ship.x + (Math.sin(preview.bearing) * length) / width;
    const y = ship.y - (Math.cos(preview.bearing) * length) / height;
    expect(isLit(x, y), 'tip of the arrow').toBe(true);
    const world = sim.bodyState(s.spec, s.tBody, s.t, { x: 0, y: 0, vx: 0, vy: 0, radius: 0 });
    const perUnit = 1 / 120;
    const worldX = 0.5 + ((world.x - s.x) * perUnit * height) / width;
    expect(isLit(worldX, 0.5 - (world.y - s.y) * perUnit), 'world').toBe(true);
  });
});

it('the circle around two circles touches both on the far side, or is the larger one', () => {
  const a = { x: 0.5, y: 0.5, r: 0.1 };
  expect(around(a, { x: 0.5, y: 0.52, r: 0.02 }, 2)).toBe(a);
  const both = around(a, { x: 0.7, y: 0.5, r: 0.05 }, 2);
  expect(both.r).toBeCloseTo(0.275);
  expect(both.x * 2 - both.r).toBeCloseTo(0.9);
  expect(both.x * 2 + both.r).toBeCloseTo(1.45);
});
