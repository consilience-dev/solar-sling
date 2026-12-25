import { PerspectiveCamera, Scene, Vector3 } from 'three';
import type { SkyPlace } from '@/contracts';
import { PostChain } from '../../../post/chain';
import { defaultPostParams } from '../../../post/params';
import { setRelativity } from '../../../relativity/uniforms';
import type { ShotContext, ShotDef } from '../../../shots/types';
import { LEGS } from '../../sky/shots/scene';
import { createCruiseSky } from '../../sky/sky';
import { DeepBaker } from '../baker';
import { DeepGalaxy, GalaxyMap } from '../galaxy';
import { DeepNebula, NEBULA_COLORS, type NebulaKind } from '../nebula';

/** The deep sky by itself, over a dark sky with stars. */
const TUNING = {
  width: 1710,
  height: 826,
  /** As in the flight: 110 degrees across is about this upright. */
  fov: 60,
  place: { kind: 'open', seed: 5, palette: 'indigo', accent: null } as SkyPlace,
  way: [0.08, 0.04, -1],
  pole: [0.28, 0.62, 0.55],
  away: 2.6,
} as const;

function open(shot: ShotContext) {
  const { ctx } = shot;
  // The sky behind is not what these are about, so a coarse one does.
  const { tier } = ctx.quality;
  ctx.quality.tier = 'low';
  const sky = createCruiseSky(LEGS.localArm, ctx, TUNING.place);
  sky.bakeNow('start');
  ctx.quality.tier = tier;
  const scene = new Scene();
  scene.add(sky.object);
  const camera = new PerspectiveCamera(TUNING.fov, shot.width / shot.height, 0.5, 60_000);
  setRelativity(ctx.shared, new Vector3(), camera.position, false);
  sky.update({ dt: 0 }, 0);
  return {
    scene,
    camera,
    pixel: (2 * Math.tan((TUNING.fov * Math.PI) / 360)) / (shot.height * shot.scale),
    render() {
      const chain = new PostChain(ctx);
      const [w, h] = [shot.width * shot.scale, shot.height * shot.scale].map(Math.round);
      chain.setSize(w!, h!, w!, h!);
      const params = defaultPostParams();
      params.autoExposure = 1;
      chain.render(scene, camera, params, 0);
      chain.dispose();
    },
  };
}

const def = (id: string, setup: ShotDef['setup']): ShotDef => ({
  ...{ id, width: TUNING.width, height: TUNING.height, setup },
  expect: { minLuma: 0.005, maxLuma: 0.8 },
});

const nebula = (kind: NebulaKind, name: string, eye: readonly [number, number, number], seed = 0, detail = 0.3) =>
  def(`deep-${kind}-${name}`, (shot) => {
    const view = open(shot);
    // Coarse, because without a graphics card the full one takes minutes.
    const cloud = new DeepNebula(shot.ctx, new DeepBaker(shot.ctx), {
      ...{ kind, seed, detail, tilt: 0, way: new Vector3(...TUNING.way).normalize() },
      ...NEBULA_COLORS[kind],
    });
    while (!cloud.isReady) cloud.advance();
    cloud.eye.set(...eye);
    cloud.update(0);
    view.scene.add(cloud.object);
    view.render();
  });

const galaxy = (name: string, nearer: number, pole: readonly [number, number, number]) =>
  def(`deep-galaxy-${name}`, (shot) => {
    const view = open(shot);
    const map = new GalaxyMap(shot.ctx, new DeepBaker(shot.ctx), new Vector3(3, 1, 4));
    while (!map.baking.done) map.baking.advance();
    const way = new Vector3(...TUNING.way).normalize();
    const it = new DeepGalaxy(shot.ctx, map, {
      ...{ way, away: TUNING.away, pole: new Vector3(...pole).normalize(), turned: 0.4 },
    });
    it.moved.copy(way).multiplyScalar(TUNING.away * nearer);
    it.update(view.pixel);
    view.scene.add(it.object);
    view.render();
  });

export default [
  nebula('cloud', 'far', [0, 0, 0]),
  nebula('cloud', 'near', [0.05, -0.03, 0.4]),
  nebula('ring', 'far', [0, 0, 0]),
  nebula('ring', 'near', [0.05, -0.03, 0.4]),
  ...[1, 2, 3, 4, 5, 6].map((n) => nebula('cloud', `seed${n}`, [0, 0, 0], n, 0.13)),
  galaxy('far', 0, TUNING.pole),
  galaxy('near', 0.66, TUNING.pole),
  galaxy('small', -5, TUNING.pole),
  galaxy('edge', 0, [0.25, 0.95, 0.13]),
];
