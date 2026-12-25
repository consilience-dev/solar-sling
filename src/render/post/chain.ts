import {
  type Camera,
  Color,
  DepthTexture,
  HalfFloatType,
  type Scene,
  type Texture,
  type TextureDataType,
  UnsignedIntType,
  Vector2,
  WebGLRenderTarget,
} from 'three';
import { forgetSamples } from '../core/forget';
import { OVERLAY_LAYER } from '../core/overlay';
import { TIERS, type TierSpec } from '../core/quality';
import { SHARP_LAYER, STAR_LAYER } from '../core/sharp';
import type { RenderContext } from '../core/types';
import agx from './agx.glsl?raw';
import { BloomChain } from './bloom';
import composite from './composite.glsl?raw';
import exposure from './exposure.glsl?raw';
import { FullscreenPass } from './fullscreen';
import fxaa from './fxaa.glsl?raw';
import gradeChunk from './grade.glsl?raw';
import output from './output.glsl?raw';
import type { PostFilter, PostFilterFactory, PostParams } from './params';
import safeSample from './safe-sample.glsl?raw';
import { SharpPass, survey } from './sharp-pass';

const TUNING = {
  bloom: { threshold: 1, knee: 0.5, maximum: 64, scatter: 0.82 },
  bloomIntensity: 0.9,
  overlayGlow: { mips: 4, threshold: 1, knee: 0, maximum: 8, scatter: 0.75, keepAlpha: true },
  /** From this device pixel ratio on, pixels are small enough for fewer overlay samples. */
  fineDpr: 1.5,
  fineSamples: 2,
  /** Smaller still, and the marks smooth their own edges: from here on it gets none, which saves much memory. */
  finestDpr: 2,
  /** The world's own pixels for each CSS pixel from which on it gets by with fewer samples too. */
  fineWorld: 1.25,
  /** How much the edges are drawn out again after the world was scaled up, and when it was not. */
  sharpen: { scaled: 0.55, whole: 0.18 },
  /** Frames without marks after which the overlay gives its memory back. */
  overlayIdleFrames: 60,
  /** Darkening of the world around overlay marks, so they read on bright backgrounds: gain and limit. */
  overlayShade: [3, 0.45] as const,
  saturation: 1.3,
  contrast: 1.12,
  /** Largest colour split, as a share of the distance to the centre. */
  maxAberration: 0.004,
  /** Scene brightness that auto-exposure aims for. Space is dark, so this sits below mid-grey. */
  exposureKey: 0.06,
  exposureRange: [0.4, 2.5] as const,
  adaptSeconds: 0.8,
  /** Reduced flashing: largest change of the bloom strength per second. */
  calmBloomPerSecond: 0.1,
  /** Frame offset of the dither pattern (R2 sequence), so it never sits still long enough to be seen. */
  ditherStep: [0.7548776662, 0.569840291] as const,
};

const filterFactories: PostFilterFactory[] = [];
/** Adds a filter between the grade and FXAA. Call it at module load, before a renderer is created. */
export function registerPostFilter(factory: PostFilterFactory): void {
  filterFactories.push(factory);
}

const texture = (): { value: Texture | null } => ({ value: null });
const hdrTarget = (samples = 0, depthBuffer = false) =>
  new WebGLRenderTarget(2, 2, { type: HalfFloatType, samples, depthBuffer });

/**
 * What a display shows needs no floats: ten bits a colour hold it finer than the display does, in half the memory. three.js
 * has no constant for this type and hands an unknown one on by its name in WebGL.
 */
const displayTarget = () =>
  new WebGLRenderTarget(2, 2, {
    type: 'UNSIGNED_INT_2_10_10_10_REV' as unknown as TextureDataType,
    internalFormat: 'RGB10_A2',
    depthBuffer: false,
  });

/** Scene to canvas: HDR, ship and stars, bloom, exposure, tonemap, grade, filters, FXAA, overlay, dither. */
export class PostChain {
  readonly filters: readonly PostFilter[];
  private readonly tier: TierSpec;
  private readonly hdr: WebGLRenderTarget;
  private readonly graded = displayTarget();
  /** Second display-referred target. Stays tiny until a filter or FXAA needs it. */
  private readonly spare = displayTarget();
  /** Where the filters of the stage `bend` move the picture. Tiny until one is on. */
  private readonly bend = hdrTarget();
  private readonly sharp: SharpPass;
  /** Stays tiny until something is drawn on it: at full size it is the largest target of all. */
  private readonly overlay = hdrTarget();
  private exposureNow = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  private exposureLast = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  private readonly bloom: BloomChain;
  private readonly glow: BloomChain;
  private readonly expose;
  private readonly composite;
  private readonly fxaa;
  private readonly output;
  private readonly savedClear = new Color();
  private canvasSize = { width: 2, height: 2, dpr: 1 };
  private idleFrames = 0;
  private adapted = false;
  private bloomLevel: number | null = null;
  private frame = 0;

  constructor(
    private readonly ctx: RenderContext,
    factories: readonly PostFilterFactory[] = filterFactories,
  ) {
    const { glsl, shared, quality } = ctx;
    ctx.registerChunk('agx', agx);
    ctx.registerChunk('safe-sample', safeSample);
    ctx.registerChunk('grade', gradeChunk);
    this.tier = TIERS[quality.tier];
    this.hdr = hdrTarget(this.tier.msaaSamples, true);
    this.sharp = new SharpPass(ctx);
    this.bloom = new BloomChain(glsl, { ...TUNING.bloom, mips: this.tier.bloomMips });
    this.glow = new BloomChain(glsl, TUNING.overlayGlow);
    this.filters = factories.map((create) => create(ctx));
    this.expose = new FullscreenPass(glsl(exposure), {
      tSmallest: texture(),
      tPrevious: texture(),
      uBlend: { value: 1 },
      uKey: { value: TUNING.exposureKey },
      uRange: { value: new Vector2(...TUNING.exposureRange) },
    });
    this.composite = new FullscreenPass(glsl(composite), {
      tHdr: texture(),
      tBloom: texture(),
      tExposure: texture(),
      uBloom: { value: 0 },
      uExposure: { value: 1 },
      uAutoExposure: { value: 0 },
      uAberration: { value: 0 },
      uVignette: { value: 0 },
      uSaturation: { value: TUNING.saturation },
      uContrast: { value: TUNING.contrast },
      uLift: { value: new Color() },
      uAspect: { value: 1 },
    });
    this.fxaa = new FullscreenPass(glsl(fxaa), {
      tWorld: texture(),
      uWorldTexel: { value: new Vector2() },
    });
    this.output = new FullscreenPass(glsl(output), {
      ...this.composite.uniforms,
      tSharp: texture(),
      tBend: texture(),
      uHasSharp: { value: false },
      uHasBend: { value: false },
      tWorld: texture(),
      tOverlay: texture(),
      tOverlayGlow: texture(),
      uSharpen: { value: 0 },
      uBlueNoise: shared.uBlueNoise,
      uOverlay: { value: 0 },
      uOverlayGlow: { value: 1 },
      uOverlayShade: { value: new Vector2() },
      uDitherOffset: { value: new Vector2() },
    });
  }

  /**
   * Call it again after a quality change, because an enabled final filter can choose the world size.
   * World size is what the scene renders at, canvas size is what the player sees. Both in pixels.
   * `canvasDpr` is the number of canvas pixels per CSS pixel.
   */
  setSize(
    worldWidth: number,
    worldHeight: number,
    canvasWidth: number,
    canvasHeight: number,
    canvasDpr = 1,
  ): void {
    const own = this.finalFilter()?.worldSize?.(canvasWidth, canvasHeight);
    const w = Math.max(2, Math.round(own?.width ?? worldWidth));
    const h = Math.max(2, Math.round(own?.height ?? worldHeight));
    this.sampleWorld((w / Math.max(2, canvasWidth)) * canvasDpr >= TUNING.fineWorld);
    this.hdr.setSize(w, h);
    this.graded.setSize(w, h);
    if (this.spare.width > 2) this.spare.setSize(w, h);
    this.bloom.setSize(w, h);
    this.canvasSize = {
      width: Math.max(2, canvasWidth),
      height: Math.max(2, canvasHeight),
      dpr: canvasDpr,
    };
    this.sharp.setSize(this.canvasSize.width, this.canvasSize.height);
    if (this.bend.width > 2) this.growBend();
    if (this.overlay.width > 2) this.growOverlay();
    for (const f of this.filters) f.setSize(w, h);
    this.composite.uniforms.uAspect.value = w / h;
    this.fxaa.uniforms.uWorldTexel.value.set(1 / w, 1 / h);
    this.ctx.shared.uResolution.value.set(w, h);
  }

  private sampleWorld(isFine: boolean): void {
    const { msaaSamples } = this.tier;
    const samples = isFine ? Math.min(TUNING.fineSamples, msaaSamples) : msaaSamples;
    if (this.hdr.samples === samples) return;
    this.hdr.samples = samples;
    this.hdr.dispose(); // three allocates it again on next use
  }

  /** The next frame uses its ideal exposure and bloom at once. Call it on a cut. */
  resetAdaptation(): void {
    this.adapted = false;
    this.bloomLevel = null;
  }

  render(scene: Scene, camera: Camera, params: PostParams, dt: number): void {
    const { renderer } = this.ctx;
    renderer.getClearColor(this.savedClear);
    const savedAlpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);

    const final = this.finalFilter();
    const { marks, sharp } = this.drawLayers(scene, camera, final === null);
    forgetSamples(renderer, this.hdr);
    this.bloom.render(renderer, this.hdr, sharp);
    if (params.autoExposure > 0) this.adapt(dt);
    this.grade(params, dt);
    const world = this.applyFilters(params, final === null);
    if (final) {
      final.render({
        renderer,
        source: world.texture,
        target: null,
        width: this.canvasSize.width,
        height: this.canvasSize.height,
        overlay: marks ? this.overlay.texture : null,
        params,
        quality: this.ctx.quality,
      });
    } else {
      if (marks) this.glow.render(renderer, this.overlay);
      this.present(world, params, marks, sharp);
    }

    renderer.setClearColor(this.savedClear, savedAlpha);
    this.frame++;
  }

  /** Draws the world, the ship and the stars, and the overlay. `canBeSharp`: the last pass knows how to lay them over it. */
  private drawLayers(
    scene: Scene,
    camera: Camera,
    canBeSharp: boolean,
  ): { marks: boolean; sharp: Texture | null } {
    const { renderer } = this.ctx;
    const { mask } = camera.layers;
    const found = survey(scene);
    const isSharp = canBeSharp && (found.hasStars || found.sharp.length > 0);
    if (isSharp && found.sharp.length > 0) this.keepDepth();
    camera.layers.disable(OVERLAY_LAYER);
    for (const layer of [STAR_LAYER, SHARP_LAYER])
      if (isSharp) camera.layers.disable(layer);
      else camera.layers.enable(layer);
    renderer.setRenderTarget(this.hdr);
    renderer.clear();
    if (isSharp) {
      this.sharp.world(scene, camera);
      this.sharp.render(scene, camera, found, this.hdr);
    } else renderer.render(scene, camera);

    const marks = found.hasMarks;
    if (marks) this.drawOverlay(scene, camera);
    else if (this.overlay.width > 2 && ++this.idleFrames > TUNING.overlayIdleFrames)
      this.shrinkOverlay();
    camera.layers.mask = mask;
    return { marks, sharp: isSharp ? this.sharp.texture : null };
  }

  /** From the first ship on, the world's depth can be read, to know what is in front of it. */
  private keepDepth(): void {
    const { hdr } = this;
    if (hdr.depthTexture) return;
    hdr.dispose(); // three allocates it again on next use
    hdr.depthTexture = new DepthTexture(hdr.width, hdr.height, UnsignedIntType);
  }

  private drawOverlay(scene: Scene, camera: Camera): void {
    const { renderer } = this.ctx;
    this.idleFrames = 0;
    this.growOverlay();
    const { background, matrixWorldAutoUpdate } = scene;
    scene.background = null;
    scene.matrixWorldAutoUpdate = false;
    camera.layers.set(OVERLAY_LAYER);
    renderer.setRenderTarget(this.overlay);
    renderer.clear();
    const autoReset = renderer.info.autoReset;
    renderer.info.autoReset = false;
    renderer.render(scene, camera);
    renderer.info.autoReset = autoReset;
    scene.background = background;
    scene.matrixWorldAutoUpdate = matrixWorldAutoUpdate;
  }

  private growOverlay(): void {
    const { width, height, dpr } = this.canvasSize;
    const { overlaySamples } = this.tier;
    const most = dpr >= TUNING.finestDpr ? 0 : dpr >= TUNING.fineDpr ? TUNING.fineSamples : 4;
    const samples = Math.min(most, overlaySamples);
    if (this.overlay.samples !== samples) {
      this.overlay.samples = samples;
      this.overlay.dispose(); // three allocates it again on next use
    }
    this.overlay.setSize(width, height);
    // The glow is soft, so extra display pixels add nothing. This also keeps its width the same on every display.
    this.glow.setSize(width / dpr, height / dpr);
  }

  private shrinkOverlay(): void {
    this.overlay.setSize(2, 2);
    this.glow.setSize(2, 2);
  }

  private adapt(dt: number): void {
    const previous = this.exposureNow;
    this.exposureNow = this.exposureLast;
    this.exposureLast = previous;
    const u = this.expose.uniforms;
    u.tSmallest.value = this.bloom.smallest;
    u.tPrevious.value = previous.texture;
    u.uBlend.value = this.adapted ? 1 - Math.exp(-dt / TUNING.adaptSeconds) : 1;
    this.expose.render(this.ctx.renderer, this.exposureNow);
    this.adapted = true;
  }

  private grade(params: PostParams, dt: number): void {
    const { quality } = this.ctx;
    const wanted = params.bloom * quality.bloom;
    const limit = quality.reducedFlashing
      ? TUNING.calmBloomPerSecond * dt
      : Number.POSITIVE_INFINITY;
    const last = this.bloomLevel ?? wanted;
    this.bloomLevel = last + Math.min(limit, Math.max(-limit, wanted - last));

    const u = this.composite.uniforms;
    u.tHdr.value = this.hdr.texture;
    u.tBloom.value = this.bloom.texture;
    u.tExposure.value = this.exposureNow.texture;
    u.uBloom.value = this.bloomLevel * TUNING.bloomIntensity * this.bloom.normalise;
    u.uExposure.value = params.exposure;
    u.uAutoExposure.value = params.autoExposure;
    u.uAberration.value = params.aberration * TUNING.maxAberration;
    u.uVignette.value = params.vignette;
    u.uLift.value.copy(params.lift);
    this.composite.render(this.ctx.renderer, this.graded);
  }

  private finalFilter(): PostFilter | null {
    let found: PostFilter | null = null;
    for (const f of this.filters) if (f.stage === 'final' && f.enabled(this.ctx.quality)) found = f;
    return found;
  }

  private applyFilters(params: PostParams, antialias: boolean): WebGLRenderTarget {
    const { renderer, quality } = this.ctx;
    let source = this.graded;
    let target = this.spare;
    for (const filter of this.filters) {
      if ((filter.stage ?? 'world') !== 'world' || !filter.enabled(quality)) continue;
      this.growSpare();
      const { width, height } = this.graded;
      filter.render({
        renderer,
        source: source.texture,
        target,
        width,
        height,
        overlay: null,
        params,
        quality,
      });
      [source, target] = [target, source];
    }
    if (!antialias || this.tier.msaaSamples > 0) return source;
    this.growSpare();
    this.fxaa.uniforms.tWorld.value = source.texture;
    this.fxaa.render(renderer, target);
    return target;
  }

  private growSpare(): void {
    const { width, height } = this.graded;
    if (this.spare.width !== width || this.spare.height !== height)
      this.spare.setSize(width, height);
  }

  /** Whether a filter bends the picture now. The last registered wins. */
  private bends(params: PostParams): boolean {
    const { quality, renderer } = this.ctx;
    const filter = this.filters.findLast((f) => f.stage === 'bend' && f.enabled(quality));
    if (!filter) return false;
    this.growBend();
    const { width, height } = this.bend;
    const source = this.graded.texture;
    filter.render({
      ...{ renderer, source, target: this.bend, width, height, overlay: null, params, quality },
    });
    return true;
  }

  private growBend(): void {
    const half = (x: number) => Math.max(3, Math.round(x / 2));
    this.bend.setSize(half(this.graded.width), half(this.graded.height));
  }

  private present(
    world: WebGLRenderTarget,
    params: PostParams,
    marks: boolean,
    sharp: Texture | null,
  ): void {
    const u = this.output.uniforms;
    u.uHasBend.value = this.bends(params);
    u.tBend.value = this.bend.texture;
    u.tSharp.value = sharp;
    u.uHasSharp.value = sharp !== null;
    u.tWorld.value = world.texture;
    const { scaled, whole } = TUNING.sharpen;
    u.uSharpen.value = world.width < this.canvasSize.width ? scaled : whole;
    u.tOverlay.value = this.overlay.texture;
    u.tOverlayGlow.value = this.glow.texture;
    u.uOverlay.value = marks ? params.overlay : 0;
    // Marks keep their width in canvas pixels, so on a fine display they put less light into the wider glow.
    const gain = this.glow.normalise * this.canvasSize.dpr;
    u.uOverlayGlow.value = params.overlayGlow * gain;
    u.uOverlayShade.value.set(TUNING.overlayShade[0] * gain, TUNING.overlayShade[1]);
    const [x, y] = TUNING.ditherStep;
    u.uDitherOffset.value.set(
      Math.floor(((this.frame * x) % 1) * 64),
      Math.floor(((this.frame * y) % 1) * 64),
    );
    this.output.render(this.ctx.renderer, null);
  }

  dispose(): void {
    for (const t of [this.hdr, this.graded, this.spare, this.bend, this.overlay]) t.dispose();
    this.hdr.depthTexture?.dispose();
    this.sharp.dispose();
    this.exposureNow.dispose();
    this.exposureLast.dispose();
    this.bloom.dispose();
    this.glow.dispose();
    for (const f of this.filters) f.dispose();
    this.expose.dispose();
    this.composite.dispose();
    this.fxaa.dispose();
    this.output.dispose();
  }
}
