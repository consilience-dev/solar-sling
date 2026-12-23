import {
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  RingGeometry,
  Scene,
  type Texture,
} from 'three';
import { toOverlay } from '../core/overlay';
import { GAME_COLORS, PALETTES } from '../core/palettes';
import type { ShotDef } from '../core/types';
import { PostChain } from '../post/chain';
import { FullscreenPass } from '../post/fullscreen';
import { defaultPostParams, type PostFilter, type PostFilterFactory } from '../post/params';
import { backgroundPlate } from './plate';

const TUNING = { blocks: 90 };

/** A bare final filter: world at 90 lines, hard blocks, overlay on top. Checks the hook, not the look of pixel mode. */
const createBlocks: PostFilterFactory = (ctx): PostFilter => {
  const pass = new FullscreenPass(
    ctx.glsl(`uniform sampler2D tWorld;
      uniform sampler2D tOverlay;
      in vec2 vUv;
      out vec4 outColor;
      #include <common>
      void main() {
        vec3 c = srgbToLinear(texelFetch(tWorld, ivec2(vUv * vec2(textureSize(tWorld, 0))), 0).rgb);
        vec4 mark = texture(tOverlay, vUv);
        outColor = vec4(linearToSrgb(c * (1.0 - mark.a) + mark.rgb), 1.0);
      }`),
    { tWorld: { value: null as Texture | null }, tOverlay: { value: null as Texture | null } },
  );
  return {
    id: 'blocks',
    stage: 'final',
    enabled: (quality) => quality.pixelMode,
    worldSize: (w, h) => ({ width: (TUNING.blocks * w) / h, height: TUNING.blocks }),
    setSize(_width, height) {
      if (height !== TUNING.blocks) throw new Error(`expected a small world, got ${height} lines`);
    },
    render({ renderer, source, target, overlay }) {
      if (target !== null || overlay === null)
        throw new Error('a final filter gets the canvas and the overlay');
      pass.uniforms.tWorld.value = source;
      pass.uniforms.tOverlay.value = overlay;
      pass.render(renderer, target);
    },
    dispose: () => pass.dispose(),
  };
};

const shot: ShotDef = {
  id: 'post-final-filter',
  expect: { minLuma: 0.05, maxLuma: 0.7, minCoverage: 0.95, maxClipped: 0.05 },
  setup({ ctx, width, height }) {
    ctx.quality.pixelMode = true;
    const aspect = width / height;
    const camera = new OrthographicCamera(-aspect, aspect, 1, -1, -1, 1);
    const scene = new Scene();
    scene.add(
      backgroundPlate(
        ctx,
        `#include <noise>
        #include <palette>
        uniform vec3 uStops[5];
        void main() {
          float n = fbm(domainWarp(vUv * vec2(3.2, 1.8), 0.7, 4), 5);
          outColor = vec4(samplePalette(uStops, n), 1.0);
        }`,
        { uStops: { value: PALETTES.teal } },
      ),
    );
    const paint = new MeshBasicMaterial({ color: GAME_COLORS.snacks });
    scene.add(toOverlay(new Mesh(new RingGeometry(0.4, 0.42, 96), paint)));
    const chain = new PostChain(ctx, [createBlocks]);
    chain.setSize(width, height, width, height);
    chain.render(scene, camera, defaultPostParams(), 0);
    chain.dispose();
  },
};
export default shot;
