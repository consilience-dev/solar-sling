import '@/ui/fonts';
import { ARCHETYPE_IDS, type ArchetypeId } from '@/contracts';
import { generateSystem } from '@/gen/systems';
import { SAMPLE_CONTEXT, sampleNode } from '@/gen/systems/testing';
import { fetchMap, MAPS, optionsOf } from '@/pieces';
import { flight } from '@/render/momentum/shots/fly';
import { defaultPostParams } from '@/render/post/params';
import type { ShotDef } from '@/render/shots/types';
import { createTransitView } from '@/render/transit';
import { launch } from '@/render/transit/shots/flights';

/**
 * A picture of every map there is, for the inventory of assets (`npm run inventory`). They come from the lists of the
 * maps, so that a new map has its picture at once.
 */
const TUNING = {
  /** Which one of a map that every number makes anew. */
  seed: 3,
  /** Rocks, as the game starts out. */
  density: 1,
  /** Seconds after the start. */
  seconds: 1,
  /** The ship of the slingshot game in its start lane: rapidity, and way in radians. */
  lane: { x: 0, w: 0.5, bearing: 0, below: 0.28 },
  frame: { alpha: 1, dt: 1 / 60, time: 12 },
  frames: 24,
  expect: { minLuma: 0.01, maxLuma: 0.7, minCoverage: 0.2, maxClipped: 0.2 },
};

const race = MAPS.map(
  (map): ShotDef => ({
    ...{ id: `map-${map.id}`, expect: TUNING.expect },
    async setup(shot) {
      const { build } = await fetchMap(map.id);
      const leg = build(map.seeds?.[0] ?? TUNING.seed, optionsOf(map, { density: TUNING.density }));
      await flight(map.id, { leg, seconds: TUNING.seconds }).setup(shot);
    },
  }),
);

const earlier = ARCHETYPE_IDS.map(
  (archetype: ArchetypeId): ShotDef => ({
    ...{ id: `map-sling-${archetype}`, expect: TUNING.expect },
    async setup({ ctx, width, height, present }) {
      const { lane, frame, frames } = TUNING;
      const spec = generateSystem(sampleNode(archetype, TUNING.seed), SAMPLE_CONTEXT);
      const post = defaultPostParams();
      const view = createTransitView({ ctx, post, modeBlend: 0, aspect: width / height });
      view.resize?.(width / height, height);
      await view.load(spec);
      const s = launch(spec, { ...lane, y: -lane.below * spec.radius });
      ctx.shared.uTime.value = frame.time;
      for (let i = 0; i < frames; i++) view.update(s, s, frame, [], null, new Float32Array(2), 0);
      present(view.scene, view.camera, { exposure: post.exposure });
      view.dispose();
    },
  }),
);

export default [...race, ...earlier];
