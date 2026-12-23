import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { makeRng } from '@/core/prng';
import { ghosts } from '@/sim';
import type { RenderContext } from '../core/types';
import {
  arrowTo,
  ClearSpace,
  GHOST_COLORS,
  GhostShips,
  ghostGeometry,
  moveWord,
  SignLines,
} from './ghosts';

const ctx = { glsl: (source: string) => source } as unknown as RenderContext;
const PILOT = new Vector3(100, 20, -300);
const EYE = new Vector3(100, 24, -289);
/** Half the width of the pilot's saucer as it is drawn, cu. */
const SHIP = 2.9;

describe('the space round the pilot', () => {
  const clear = new ClearSpace();
  clear.set(PILOT, EYE);

  it('has nothing of a ghost near the ship, or in front of it or behind it on screen', () => {
    const rng = makeRng(4);
    const p = new Vector3();
    const toShip = PILOT.clone().sub(EYE);
    const own = Math.atan(SHIP / toShip.length());
    let hidden = 0;
    for (let i = 0; i < 5000; i++) {
      p.set(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).multiplyScalar(rng.range(0, 400));
      p.add(PILOT);
      const angle = p.clone().sub(EYE).angleTo(toShip);
      const covers = p.distanceTo(PILOT) < 20 || angle < own;
      if (!covers) continue;
      hidden += 1;
      expect(clear.at(p)).toBe(0);
    }
    expect(hidden).toBeGreaterThan(100);
  });

  it('shows all of a ghost that is away from the ship', () => {
    expect(clear.at(new Vector3(200, 40, -400))).toBe(1);
  });
});

describe('ghosts', () => {
  const at = (x: number, y: number, z: number): ghosts.GhostPose =>
    Object.assign(ghosts.newPose(), { x, y, z });
  const camera = new PerspectiveCamera(70, 16 / 9, 0.5, 60_000);
  camera.position.copy(EYE);
  camera.updateMatrixWorld();
  const drawn = (ships: GhostShips): number =>
    ships.object.children.filter((o) => o.visible && o.name.startsWith('ghost')).length;

  it('that fly in the very place of the pilot are not drawn', () => {
    const ships = new GhostShips(ctx);
    const events = [{ step: 1, name: 'dodge', index: 0, way: [100, 0, 0] as ghosts.Vec }];
    const ghost = { pose: at(100, 20, 300), events, color: GHOST_COLORS.ace, label: 'Ace' };
    for (let i = 0; i < 5; i++) ships.update([ghost], PILOT, camera, 1 / 60);
    const [, bodies, marks] = ships.object.children;
    expect([bodies!.visible, marks!.visible]).toEqual([false, false]);
    ships.update([], PILOT, camera, 1 / 60);
    expect(drawn(ships)).toBe(0);
    ships.dispose();
  });

  it('are one shape with the paint and lamps of the ship, light enough for four', () => {
    const shape = ghostGeometry();
    const count = shape.getAttribute('position').count;
    for (const name of ['normal', 'aPaint', 'aGlow']) {
      expect(shape.getAttribute(name).count).toBe(count);
      expect(Array.from(shape.getAttribute(name).array).every(Number.isFinite)).toBe(true);
    }
    expect((4 * count) / 3).toBeLessThan(120_000);
  });

  it('name a dodge by the side the pilot sat on, however the ship was rolled', () => {
    const pose = ghosts.newPose();
    const word = (name: string, way: ghosts.Vec = [0, 0, 0]): string =>
      moveWord({ step: 1, name, index: 0, way }, pose);
    expect(word('dodge', [100, 0, 0])).toBe('DODGE RIGHT');
    expect(word('dodge', [0, -100, 0])).toBe('DODGE DOWN');
    // Upside down.
    Object.assign(pose, { up: [0, -1, 0], right: [-1, 0, 0] });
    expect(word('dodge', [100, 0, 0])).toBe('DODGE LEFT');
    expect([word('glide'), word('bounce')]).toEqual(['GLIDE', 'BOUNCE']);
    expect([word('stall'), word('kick'), word('skim'), word('hit')]).toEqual([
      'STALL',
      'KICK',
      'SKIM',
      '',
    ]);
  });
});

describe('the signs of ghosts', () => {
  const camera = new PerspectiveCamera(70, 16 / 9, 0.5, 60_000);
  const lines = new SignLines();
  /** On screen: across and up in halves of its height, at any distance. */
  const line = (x: number, y: number, far = 500): number => {
    const half = far * Math.tan((35 * Math.PI) / 180);
    return lines.lineFor(new Vector3(x * half, y * half, -far), camera, 0.08, 0.026);
  };

  it('hang below each other where they would lie on each other, whatever their distance', () => {
    lines.begin();
    expect(line(0, 0)).toBeCloseTo(0);
    expect(line(0.05, 0, 900)).toBeCloseTo(1);
    // Half a line above the first, which it still touches, and the second as well once it hangs lower.
    expect(line(-0.05, 0.026)).toBeCloseTo(2.5);
    expect(line(0.4, 0)).toBeCloseTo(0);
    expect(line(0, 0.2)).toBeCloseTo(0);
  });

  it('leave a ghost behind the camera out of it', () => {
    lines.begin();
    expect(line(0, 0, -200)).toBe(0);
    expect(line(0, 0)).toBeCloseTo(0);
  });

  it('leave the ghost at the next ring in full view of the ring camera', () => {
    const clear = new ClearSpace();
    clear.set(PILOT, EYE);
    const toShip = PILOT.clone().sub(EYE);
    const own = Math.atan(SHIP / toShip.length());
    const up = new Vector3(0, 1, 0).cross(toShip).cross(toShip).normalize().negate();
    const ahead = toShip.clone().normalize();
    const at = (sizes: number): number => {
      const way = ahead.clone().multiplyScalar(Math.cos(sizes * own));
      way.addScaledVector(up, Math.sin(sizes * own)).multiplyScalar(300);
      return clear.at(way.add(EYE));
    };
    expect(at(1.6)).toBe(1);
    expect(at(1)).toBe(0);
  });
});

describe('the arrow to a ghost out of view', () => {
  const camera = new PerspectiveCamera(70, 16 / 9, 0.5, 60_000);
  const tanHalf = Math.tan((35 * Math.PI) / 180);
  const arrow = (x: number, y: number, z: number) => arrowTo(new Vector3(x, y, z), camera, tanHalf);

  it('is not there while the ghost is in view', () => {
    expect(arrow(0, 0, -300)).toBeNull();
    expect(arrow(300, -100, -300)).toBeNull();
  });

  it('is near the edge on the side of the ghost, also when it is behind the camera', () => {
    expect(arrow(900, 0, -300)).toMatchObject({ y: 0, angle: 0 });
    expect(arrow(900, 0, 300)!.x).toBeCloseTo(0.8 * (16 / 9));
    expect(arrow(0, 900, -300)!.y).toBeCloseTo(0.7);
    expect(arrow(-50, -50, 300)!.angle).toBeCloseTo(-0.75 * Math.PI);
    expect(arrow(0, 0, 300)!.y).toBeCloseTo(-0.7);
  });
});
