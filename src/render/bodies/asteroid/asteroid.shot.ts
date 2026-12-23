import { Color, OrthographicCamera, PerspectiveCamera, Scene, Vector3 } from 'three';
import { makeRng } from '@/core/prng';
import type { LightInfo } from '../../core/types';
import { installRelativityLUTs, setRelativity } from '../../relativity/uniforms';
import { paintedBackdrop } from '../../ship/shots/backdrop';
import { sampleBody } from '../../shots/debugSpecs';
import type { ShotContext, ShotDef } from '../../shots/types';
import { createAsteroid } from './asteroid';
import { createFragmentBurst } from './burst';
import { createRockField } from './field';

const star = (x: number, y: number, z: number, hex: string): LightInfo => ({
  position: new Vector3(x, y, z),
  color: new Color(hex),
  intensity: 1,
  radius: 5,
});
const EXPECT = { minLuma: 0.03, maxLuma: 0.5, minCoverage: 0.9, maxClipped: 0.04 };

const single: ShotDef = {
  id: 'rock-single',
  expect: EXPECT,
  setup(shot) {
    const scene = new Scene();
    scene.add(paintedBackdrop(shot, { palette: 'violet', seed: 9, gain: 0.7 }));
    const camera = new PerspectiveCamera(30, shot.width / shot.height, 0.1, 500);
    camera.position.z = 30;
    camera.updateMatrixWorld();
    const lights = [star(-60, 40, 30, '#ffd9b0')];
    ['#a88f7a', '#8f7fb0', '#b0764f'].forEach((tint, i) => {
      const visual = { type: 'asteroid', seed: 11 + i * 7, tint } as const;
      const view = createAsteroid(sampleBody(i, visual), visual, shot.ctx);
      view.object.position.set((i - 1) * 9, i === 1 ? 1 : -0.8, 0);
      view.update({ time: 2, dt: 0, lights, camera, modeBlend: 1 }, i === 1 ? 5 : 3.6);
      scene.add(view.object);
    });
    shot.present(scene, camera);
  },
};

/** Draws a full field of 600 on its own, counts the draw calls, then checks that nothing stays on the GPU. */
function assertOneDrawCall({ ctx }: ShotContext): void {
  const { renderer } = ctx;
  const before = renderer.info.memory.geometries;
  const field = createRockField(ctx, { count: 600, seed: 1, tint: '#b39a86' });
  for (let i = 0; i < 600; i++) field.setRock(i, i % 30, Math.floor(i / 30), 0, 0.4, i);
  field.commit();
  const camera = new OrthographicCamera(0, 30, 20, 0, 0.1, 10);
  camera.position.z = 5;
  const scene = new Scene();
  scene.add(field.object);
  renderer.render(scene, camera);
  const { calls } = renderer.info.render;
  if (calls !== 1) throw new Error(`600 rocks took ${calls} draw calls`);
  field.dispose();
  const left = renderer.info.memory.geometries - before;
  if (left !== 0) throw new Error(`rock field left ${left} geometries behind`);
}

/** 300 rocks orbiting a star just off the left edge. `beta` 0 = seen from above, else flown past in Cruise. */
function belt(id: string, beta: number): ShotDef {
  return {
    id,
    expect: EXPECT,
    setup(shot) {
      const { ctx } = shot;
      const scene = new Scene();
      scene.add(paintedBackdrop(shot, { palette: 'teal', seed: 21, gain: 0.7 }));
      const aspect = shot.width / shot.height;
      let camera: OrthographicCamera | PerspectiveCamera;
      if (beta > 0) {
        camera = new PerspectiveCamera(70, aspect, 0.1, 900);
        camera.position.set(66, -40, 12);
        camera.lookAt(60, 40, -4);
        installRelativityLUTs(ctx.shared);
        const ahead = camera.getWorldDirection(new Vector3()).multiplyScalar(beta);
        setRelativity(ctx.shared, ahead, camera.position, false);
      } else {
        camera = new OrthographicCamera(-62 * aspect, 62 * aspect, 62, -62, 0.1, 400);
        camera.position.set(58, 0, 100);
      }
      camera.updateMatrixWorld();
      const field = createRockField(ctx, { count: 300, seed: 4, tint: '#b39a86' });
      const rng = makeRng(77);
      for (let i = 0; i < 300; i++) {
        const angle = rng.range(-1.1, 1.1);
        const r = 72 + rng.normal() * 9;
        const size = 0.5 + 2.6 * rng.float() ** 3;
        field.setRock(
          i,
          Math.cos(angle) * r,
          Math.sin(angle) * r,
          rng.normal() * 3,
          size,
          rng.range(0, 6),
        );
      }
      field.commit();
      field.light({ lights: [star(0, 0, 4, '#ffc98f')], camera });
      scene.add(field.object);
      if (beta === 0) assertOneDrawCall(shot);
      shot.present(scene, camera);
    },
  };
}

const burst: ShotDef = {
  id: 'rock-burst',
  expect: EXPECT,
  setup(shot) {
    const scene = new Scene();
    scene.add(paintedBackdrop(shot, { palette: 'violet', seed: 31, gain: 0.7 }));
    const camera = new OrthographicCamera(-21, 21, 11.8, -11.8, 0.1, 200);
    camera.position.z = 100;
    camera.updateMatrixWorld();
    const effect = createFragmentBurst(shot.ctx, 5);
    scene.add(effect.object);
    const lights = [star(-50, 40, 30, '#ffd9b0')];
    const run = (steps: number) => {
      for (let i = 0; i < steps; i++) effect.update({ dt: 1 / 60, lights, camera });
    };
    // Left to right: older to fresher.
    effect.trigger(new Vector3(-15, -2, 0), new Vector3(18, 8, 0), '#a88f7a', 2);
    run(14);
    effect.trigger(new Vector3(0, 1, 0), new Vector3(10, 10, 0), '#8f7fb0', 2);
    run(12);
    effect.trigger(new Vector3(13, 0, 0), new Vector3(12, -4, 0), '#b0764f', 2);
    run(5);
    shot.present(scene, camera);
  },
};

export default [single, belt('rock-field', 0), belt('rock-field-moving', 0.6), burst];
