import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { cruise } from '@/sim';
import { PostChain } from '../../../post/chain';
import { defaultPostParams } from '../../../post/params';
import { setRelativity } from '../../../relativity/uniforms';
import type { ShotDef } from '../../../shots/types';
import { createCruiseSky } from '../../sky/sky';
import { createNebulaField } from '..';

/** The camera of the race: degrees upright, and frames until every far cloud has its still. */
const TUNING = { fov: 77.6, frames: 36 };

/** What stands behind every race: the painted sky and its clouds, with nothing before them. */
const background = (id: string, fov: number, aim: readonly [number, number]): ShotDef => ({
  id,
  width: 1280,
  height: 720,
  expect: { minLuma: 0.02, maxLuma: 0.6, minCoverage: 0.6, maxClipped: 0.08 },
  setup({ ctx, width, height }) {
    const { backdrop } = cruise.fxFork;
    const sky = createCruiseSky(backdrop, ctx, backdrop.placeFrom);
    sky.bakeNow('start');
    const field = createNebulaField(ctx, backdrop.nebulae);
    const scene = new Scene();
    scene.add(sky.object, field.object);
    const camera = new PerspectiveCamera(fov, width / height, 0.5, 60_000);
    camera.lookAt(aim[0], aim[1], -1);
    camera.updateMatrixWorld();
    ctx.shared.uResolution.value.set(width, height);
    setRelativity(ctx.shared, new Vector3(), camera.position, false);
    const chain = new PostChain(ctx);
    chain.setSize(width, height, width, height);
    for (let i = 0; i < TUNING.frames; i++) {
      field.update({ time: 0, dt: 0, lights: [], camera, modeBlend: 1 });
      field.prepare();
    }
    sky.update({ dt: 0 }, 0);
    sky.prepare(camera);
    const params = defaultPostParams();
    params.autoExposure = 1;
    chain.resetAdaptation();
    chain.render(scene, camera, params, 0);
    chain.dispose();
  },
});

export default [
  background('background', TUNING.fov, [0, 0]),
  // The cloud that PG called a smoke ball, close enough to judge its edges.
  background('background-left', TUNING.fov / 3, [-0.75, 0.0]),
] satisfies ShotDef[];
