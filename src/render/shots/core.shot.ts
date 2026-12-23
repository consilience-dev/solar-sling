import { Color, HalfFloatType, PerspectiveCamera, Scene, Vector3, WebGLRenderTarget } from 'three';
import type { CruiseState, FrameInfo, LegSpec, TransitState } from '@/contracts';
import { createPlaceholderView } from '../bodies/placeholder';
import { pickTier } from '../core/gpuInfo';
import { defaultQuality } from '../core/quality';
import { createRenderer } from '../core/renderer';
import { FullscreenPass } from '../post/fullscreen';
import '../transit';
import { launch } from '../transit/shots/flights';
import { SAMPLE_SYSTEM, SAMPLE_VISUALS, sampleBody } from './debugSpecs';
import { backgroundPlate } from './plate';
import type { ShotContext, ShotDef } from './types';

const FRAME: FrameInfo = { alpha: 1, dt: 1 / 60, time: 0 };

/** star, planet, neutron star / black hole, asteroid, station, lit from the upper left. */
const placeholders: ShotDef = {
  id: 'core-placeholders',
  expect: { minLuma: 0.03, maxLuma: 0.5, minCoverage: 0.95, maxClipped: 0.12 },
  setup({ ctx, present, width, height }) {
    const camera = new PerspectiveCamera(40, width / height, 0.1, 200);
    camera.position.z = 38;
    const scene = new Scene();
    scene.add(
      backgroundPlate(
        ctx,
        'void main() { outColor = vec4(mix(vec3(0.006, 0.004, 0.02), vec3(0.03, 0.012, 0.07), vUv.y), 1.0); }',
      ),
    );
    const light = {
      position: new Vector3(-40, 30, 40),
      color: new Color(1, 0.95, 0.88),
      intensity: 1.6,
      radius: 5,
    };
    SAMPLE_VISUALS.forEach((visual, i) => {
      const view = createPlaceholderView(sampleBody(i, visual), visual, ctx);
      view.object.position.set(((i % 3) - 1) * 13, i < 3 ? 6.5 : -6.5, 0);
      view.update({ time: 0, dt: 0, lights: [light], camera, modeBlend: 1 }, 4);
      scene.add(view.object);
    });
    present(scene, camera);
  },
};

async function gameRenderer({ canvas, renderer, width, height }: ShotContext, debugViews = true) {
  const game = createRenderer({ renderer, dynamicResolution: false, debugViews });
  await game.init(canvas, defaultQuality('high'));
  game.resize(width, height, 1);
  return game;
}

const once = (target: EventTarget, type: string) =>
  new Promise<void>((resolve) => target.addEventListener(type, () => resolve(), { once: true }));

/** Draws once while the GPU context is lost and once after it came back. */
async function loseAndRestore(shot: ShotContext, draw: () => void): Promise<void> {
  const lost = once(shot.canvas, 'webglcontextlost');
  shot.renderer.forceContextLoss();
  await lost;
  // The browser allows a restore only after the lost event has finished dispatching.
  await new Promise((resolve) => setTimeout(resolve, 0));
  draw();
  const restored = once(shot.canvas, 'webglcontextrestored');
  shot.renderer.forceContextRestore();
  await restored;
  draw();
}

/** One texel of the blackbody lookup texture, read through the GPU. */
function sampleBlackbody({ ctx, renderer }: ShotContext): number {
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  const pass = new FullscreenPass(
    'uniform sampler2D uBlackbodyLUT; out vec4 outColor; void main() { outColor = texture(uBlackbodyLUT, vec2(0.5)); }',
    { uBlackbodyLUT: ctx.shared.uBlackbodyLUT },
  );
  pass.render(renderer, target);
  const texel = new Uint16Array(4);
  renderer.readRenderTargetPixels(target, 0, 0, 1, 1, texel);
  pass.dispose();
  target.dispose();
  return texel[0]!;
}

/** The GameRenderer with its built-in Transit view, drawn again after losing and restoring the GPU context. */
const debugTransit: ShotDef = {
  id: 'core-debug-transit',
  expect: { minLuma: 0.01, maxLuma: 0.4, minCoverage: 0.9, maxClipped: 0.1 },
  async setup(shot) {
    const game = await gameRenderer(shot);
    game.setMode('transit');
    await game.transit.load(SAMPLE_SYSTEM);
    // The debug view reads only the ship position and the time.
    const state = { t: 3, x: -34, y: -48 } as TransitState;
    const draw = () => {
      game.transit.update(state, state, FRAME, [], null, new Float32Array(0), 0);
      game.render(FRAME);
    };
    draw();
    const readLut = () => sampleBlackbody(shot);
    const before = readLut();
    if (before === 0) throw new Error('the blackbody texture is empty');
    await loseAndRestore(shot, draw);
    const { drawCalls } = game.stats();
    if (drawCalls === 0) throw new Error('nothing was drawn after the context was restored');
    if (readLut() !== before) throw new Error('lookup textures were not uploaded again');
  },
};

/** The same with the real slingshot view: the painted sky lives in textures that have to be painted again. */
const restoredTransit: ShotDef = {
  id: 'core-restored-transit',
  expect: { minLuma: 0.03, maxLuma: 0.5, minCoverage: 0.9, maxClipped: 0.1 },
  async setup(shot) {
    const game = await gameRenderer(shot, false);
    game.setMode('transit');
    await game.transit.load(SAMPLE_SYSTEM);
    const state = launch(SAMPLE_SYSTEM, { x: -34, y: -48, w: 0.5, bearing: 0, t: 3 });
    const draw = () => {
      game.transit.update(state, state, FRAME, [], null, new Float32Array(0), 0);
      game.render(FRAME);
    };
    draw();
    await loseAndRestore(shot, draw);
  },
};

/** The built-in Cruise view with auto-exposure and aberration. */
const debugCruise: ShotDef = {
  id: 'core-debug-cruise',
  expect: { minLuma: 0.01, maxLuma: 0.5, minCoverage: 0.9, maxClipped: 0.1 },
  async setup(shot) {
    const game = await gameRenderer(shot);
    game.setMode('cruise');
    const leg = {
      seed: shot.seed,
      length: 6000,
      ringRadius: 14,
      destinations: [
        { nodeId: 1, x: 0, y: 0, captureRadius: 40, rings: [0, 0, 120, 12, 4, 220, 30, 10, 340] },
      ],
      hazards: [{ kind: 'debris', x: -40, y: 12, z: 160, radius: 14, damage: 1 }],
      backdrop: { paletteFrom: 'violet' },
    } as unknown as LegSpec;
    await game.cruise.load(leg);
    const state = { x: 0, y: 0, z: 20, nx: 0, ny: 0, nz: 1, w: 1 } as CruiseState;
    game.cruise.update(state, state, FRAME, []);
    game.render(FRAME);
  },
};

/** Switched from High to Low at run time: no MSAA, FXAA, 0.6 scale upscaled. Overlay lines must stay sharp. */
const lowTier: ShotDef = {
  id: 'core-low-tier',
  expect: { minLuma: 0.01, maxLuma: 0.4, minCoverage: 0.9, maxClipped: 0.1 },
  async setup(shot) {
    const picked = pickTier();
    if (picked !== 'high') throw new Error(`software rendering must pick 'high', got '${picked}'`);
    const game = await gameRenderer(shot);
    game.setMode('transit');
    await game.transit.load(SAMPLE_SYSTEM);
    game.setQuality(defaultQuality('low'));
    const state = { t: 3, x: -34, y: -48 } as TransitState;
    game.transit.update(state, state, FRAME, [], null, new Float32Array(0), 0);
    game.render(FRAME);
    const { resolutionScale } = game.stats();
    if (resolutionScale !== 0.6) throw new Error(`expected scale 0.6, got ${resolutionScale}`);
  },
};

/** A Retina display: twice the canvas pixels, the world at the same size, lines sharper, glow equally wide. */
const fineDisplay: ShotDef = {
  id: 'core-fine-display',
  expect: { minLuma: 0.01, maxLuma: 0.4, minCoverage: 0.9, maxClipped: 0.1 },
  async setup(shot) {
    const game = await gameRenderer(shot);
    game.resize(shot.width / 2, shot.height / 2, 2);
    game.setMode('transit');
    await game.transit.load(SAMPLE_SYSTEM);
    const state = { t: 3, x: -34, y: -48 } as TransitState;
    game.transit.update(state, state, FRAME, [], null, new Float32Array(0), 0);
    game.render(FRAME);
  },
};

export default [placeholders, debugTransit, restoredTransit, debugCruise, lowTier, fineDisplay];
