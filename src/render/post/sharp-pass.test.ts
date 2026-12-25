import {
  AdditiveBlending,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  PerspectiveCamera,
  PointLight,
  Points,
  Scene,
  Vector3,
  type WebGLRenderer,
} from 'three';
import { describe, expect, it } from 'vitest';
import { toOverlay } from '../core/overlay';
import {
  FRONT_LAYER,
  SHARP_LAYER,
  STAR_LAYER,
  seeingAll,
  toFront,
  toSharp,
  toStars,
} from '../core/sharp';
import { CoverBlending } from './cover';
import { screenRect, survey } from './sharp-pass';

const canvas = { width: 3420, height: 1652 };
const eye = () => {
  const camera = new PerspectiveCamera(70, canvas.width / canvas.height, 0.5, 60_000);
  camera.position.set(3, 2, 5);
  camera.lookAt(3, 1, -20);
  camera.updateMatrixWorld();
  return camera;
};

describe('the part of the screen that the ship is in', () => {
  it('holds every point of the ball around it, and little more', () => {
    const camera = eye();
    for (const at of [new Vector3(3, 0, -8), new Vector3(12, 4, -9), new Vector3(-6, -5, -14)]) {
      const reach = 4;
      const rect = screenRect(at, reach, camera, canvas)!;
      const [xs, ys]: [number[], number[]] = [[], []];
      const p = new Vector3();
      for (let i = 0; i < 4000; i++) {
        // Even steps round the ball: a golden spiral.
        const y = 1 - (2 * (i + 0.5)) / 4000;
        const r = Math.sqrt(1 - y * y);
        p.set(r * Math.cos(2.399963 * i), y, r * Math.sin(2.399963 * i));
        p.multiplyScalar(reach).add(at).project(camera);
        xs.push(Math.min(canvas.width, Math.max(0, (0.5 + 0.5 * p.x) * canvas.width)));
        ys.push(Math.min(canvas.height, Math.max(0, (0.5 + 0.5 * p.y) * canvas.height)));
      }
      const slack = 8;
      const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(slack);
      expect(rect.x).toBeLessThanOrEqual(Math.min(...xs));
      expect(rect.x + rect.width).toBeGreaterThanOrEqual(Math.max(...xs));
      expect(rect.y).toBeLessThanOrEqual(Math.min(...ys));
      expect(rect.y + rect.height).toBeGreaterThanOrEqual(Math.max(...ys));
      near(rect.x, Math.min(...xs));
      near(rect.x + rect.width, Math.max(...xs));
      near(rect.y, Math.min(...ys));
      near(rect.y + rect.height, Math.max(...ys));
    }
  });

  it('is the whole screen from inside the ball, and nothing behind the camera or beside the view', () => {
    const camera = eye();
    expect(screenRect(camera.position, 4, camera, canvas)).toEqual({ x: 0, y: 0, ...canvas });
    expect(screenRect(new Vector3(3, 2, 30), 4, camera, canvas)).toBeNull();
    expect(screenRect(new Vector3(500, 2, -8), 4, camera, canvas)).toBeNull();
  });
});

describe('what is drawn sharp', () => {
  const plain = () => new Mesh(undefined, new MeshBasicMaterial());
  const glow = () =>
    new Mesh(
      undefined,
      new MeshBasicMaterial({ transparent: true, blending: AdditiveBlending, depthWrite: false }),
    );

  it('takes the hull and its glass out of the world, and leaves its fire in', () => {
    const [hull, fire] = [plain(), glow()];
    const glass = new Mesh(
      undefined,
      new MeshPhysicalMaterial({ transparent: true, blending: AdditiveBlending }),
    );
    const light = new PointLight();
    const ship = new Group().add(hull, fire, glass, light);
    toSharp(ship, { middle: ship, reach: 5 });
    const scene = new Scene().add(ship, plain(), toStars(new Points()), toOverlay(plain()));
    const found = survey(scene);
    expect(found).toEqual({
      hasMarks: true,
      hasStars: true,
      sharp: [{ middle: ship, reach: 5 }],
    });
    const layersOf = (o: Mesh | PointLight) =>
      [0, SHARP_LAYER, FRONT_LAYER].map((l) => o.layers.isEnabled(l));
    expect(layersOf(hull)).toEqual([false, true, false]);
    expect(layersOf(glass)).toEqual([false, true, false]);
    // In the world, and once more over the hull.
    expect(layersOf(fire)).toEqual([true, false, true]);
    // The same lights in both pictures, or the shaders of the hull would be compiled twice.
    expect(layersOf(light)).toEqual([true, true, false]);
  });

  it('does not look at what is hidden', () => {
    const ship = toSharp(new Group().add(plain()), { middle: new Group(), reach: 1 });
    ship.visible = false;
    expect(survey(new Scene().add(ship)).sharp).toEqual([]);
  });

  it('draws in front of the hull only what can be seen through', () => {
    const [rock, dust] = [plain(), glow()];
    toFront(new Group().add(rock, dust));
    expect(rock.layers.isEnabled(FRONT_LAYER)).toBe(false);
    expect(rock.material.stencilWrite).toBe(false);
    expect(dust.layers.isEnabled(FRONT_LAYER)).toBe(true);
  });

  it('shows everything to a camera outside the chain, and gives its layers back', () => {
    const camera = new PerspectiveCamera();
    const { mask } = camera.layers;
    seeingAll(camera, () => {
      for (const layer of [0, STAR_LAYER, SHARP_LAYER])
        expect(camera.layers.isEnabled(layer)).toBe(true);
    });
    expect(camera.layers.mask).toBe(mask);
  });
});

describe('the alpha of the world', () => {
  const [ZERO, ONE, SRC_ALPHA, ONE_MINUS_SRC_ALPHA] = [0, 1, 770, 771];
  it('is left alone by added light while it counts as cover, and by nothing else', () => {
    const calls: number[][] = [];
    const gl = {
      ...{ ZERO, ONE },
      blendFuncSeparate: (...factors: number[]) => void calls.push(factors),
      blendFunc() {},
    };
    const last = () => calls.at(-1);
    const cover = CoverBlending.of({ getContext: () => gl } as unknown as WebGLRenderer);
    const added = [SRC_ALPHA, ONE, ONE, ONE];
    gl.blendFuncSeparate(...added);
    expect(last()).toEqual(added);
    // three.js believes that these are set and does not ask again.
    cover.during(() => {
      expect(last()).toEqual([SRC_ALPHA, ONE, ZERO, ONE]);
      const laid = [SRC_ALPHA, ONE_MINUS_SRC_ALPHA, ONE, ONE_MINUS_SRC_ALPHA];
      gl.blendFuncSeparate(...laid);
      expect(last()).toEqual(laid);
      (gl.blendFunc as (a: number, b: number) => void)(ONE, ONE);
      expect(last()).toEqual([ONE, ONE, ZERO, ONE]);
    });
    expect(last()).toEqual([ONE, ONE, ONE, ONE]);
  });
});
