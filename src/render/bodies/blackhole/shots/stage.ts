import {
  type Camera,
  Group,
  Matrix4,
  OrthographicCamera,
  PerspectiveCamera,
  Scene,
  Vector3,
} from 'three';
import type { BlackHoleVisual, PaletteId } from '@/contracts';
import { PALETTES } from '../../../core/palettes';
import { installRelativityLUTs } from '../../../relativity/uniforms';
import { sampleBody } from '../../../shots/debugSpecs';
import { backgroundPlate } from '../../../shots/plate';
import type { ShotContext } from '../../../shots/types';
import { type BlackHoleView, createBlackHoleView } from '../index';
import sky from './sky.glsl?raw';

export const STELLAR: BlackHoleVisual = {
  type: 'blackHole',
  horizonRadius: 1,
  disk: { inner: 3, outer: 8, tempK: 15000 },
  spin: 0.5,
  jets: false,
  seed: 11,
};
export const SGR_A: BlackHoleVisual = {
  type: 'blackHole',
  horizonRadius: 1,
  disk: { inner: 2.6, outer: 6.5, tempK: 5200 },
  spin: 0.6,
  jets: false,
  seed: 26,
};

export interface Stage {
  scene: Scene;
  camera: Camera;
  add(visual: BlackHoleVisual, at?: Vector3, radius?: number, tilt?: Vector3): BlackHoleView;
  update(time: number, modeBlend: number): void;
  dispose(): void;
}

export interface StageOptions {
  palette?: PaletteId;
  clouds?: number;
}

export function createStage(shot: ShotContext, camera: Camera, options: StageOptions = {}): Stage {
  const { ctx } = shot;
  installRelativityLUTs(ctx.shared);
  const scene = new Scene();
  camera.updateMatrixWorld(true);
  const stops = PALETTES[options.palette ?? 'violet'];
  // The sky is seen by direction, so the flat map camera borrows an eye above the stage.
  const seen = camera instanceof OrthographicCamera ? mapEye(camera) : camera;
  const fromScreen = new Matrix4().multiplyMatrices(seen.matrixWorld, seen.projectionMatrixInverse);
  scene.add(
    backgroundPlate(ctx, ctx.glsl(sky), {
      uFromScreen: { value: fromScreen },
      uEye: { value: new Vector3().setFromMatrixPosition(seen.matrixWorld) },
      uSkyA: { value: stops[2] },
      uSkyB: { value: stops[3] },
      uSkyC: { value: stops[4] },
      uClouds: { value: options.clouds ?? 0.6 },
    }),
  );
  const views: Array<{ view: BlackHoleView; radius: number }> = [];
  return {
    scene,
    camera,
    add(visual, at = new Vector3(), radius = 1, tilt) {
      const scaled = {
        ...visual,
        horizonRadius: radius,
        disk: visual.disk && {
          ...visual.disk,
          inner: visual.disk.inner * radius,
          outer: visual.disk.outer * radius,
        },
      };
      const view = createBlackHoleView(sampleBody(views.length, scaled, { radius }), scaled, ctx);
      const holder = new Group();
      holder.position.copy(at);
      if (tilt) view.object.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), tilt.normalize());
      holder.add(view.object);
      scene.add(holder);
      views.push({ view, radius });
      return view;
    },
    update(time, modeBlend) {
      const frame = { time, dt: 0, lights: [], camera, modeBlend };
      for (const { view, radius } of views) view.update(frame, radius);
    },
    dispose() {
      for (const { view } of views) view.dispose();
    },
  };
}

function mapEye(map: OrthographicCamera): PerspectiveCamera {
  const eye = new PerspectiveCamera(50, (map.right - map.left) / (map.top - map.bottom), 0.1, 10);
  eye.updateMatrixWorld(true);
  return eye;
}

/** Map camera looking straight down, `height` world units tall. */
export function mapCamera({ width, height }: ShotContext, tall: number): OrthographicCamera {
  const half = tall / 2;
  const wide = (half * width) / height;
  const camera = new OrthographicCamera(-wide, wide, half, -half, 0.1, 4000);
  camera.position.z = 1000;
  camera.updateProjectionMatrix();
  return camera;
}

/** Chase camera at `distance`, `above` radians over the disc plane, looking at the origin. */
export function orbitCamera(
  { width, height }: ShotContext,
  distance: number,
  above: number,
  fov = 40,
  roll = 0,
): PerspectiveCamera {
  const camera = new PerspectiveCamera(fov, width / height, 0.05, 5000);
  camera.position.set(0, -Math.cos(above) * distance, Math.sin(above) * distance);
  camera.up.set(Math.sin(roll), 0, Math.cos(roll));
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
  return camera;
}

export const DEG = Math.PI / 180;
