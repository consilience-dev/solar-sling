import { NoToneMapping, WebGLRenderer } from 'three';
import type {
  FrameInfo,
  GameMode,
  GameRenderer,
  QualitySettings,
  QualityTier,
  RenderStats,
} from '@/contracts';
import '../bodies/all';
import { PostChain } from '../post/chain';
import { defaultPostParams, type PostParams } from '../post/params';
import { AutoQuality } from './autoQuality';
import { createRenderContext } from './context';
import { createDebugCruiseView, createDebugTransitView } from './debugViews';
import { GpuTimer } from './gpuTimer';
import { keepPrograms } from './keepPrograms';
import { TIERS } from './quality';
import type { RenderContext } from './types';
import {
  type CruiseSceneView,
  type SceneSource,
  type TransitSceneView,
  type ViewHost,
  viewFactories,
} from './views';
import { type Rehearsal, Warmup } from './warmup';

const TUNING = { statsBlend: 0.1, cruiseFrom: 0.5 };

export interface RendererOptions {
  /** Use an existing renderer, for shots. It is not disposed. */
  renderer?: WebGLRenderer;
  /** Off in shots, where frame times mean nothing. */
  dynamicResolution?: boolean;
  /** Use the built-in debug views even when real ones are registered. */
  debugViews?: boolean;
  /** Views load a little per rendered frame, so waiting for them needs a running game. Off: all at once. */
  spreadLoading?: boolean;
}

/** What is really drawn at the moment, in pixels. */
export interface DrawnPicture {
  tier: QualityTier;
  /** The machine was too slow for the tier that was chosen. */
  isLowered: boolean;
  world: { width: number; height: number };
  screen: { width: number; height: number };
}

/** The renderer of the game, with a way to prepare scenes that come later. */
export interface PreparingRenderer extends GameRenderer {
  /** Queues a scene whose shaders should be ready early. Before `init` it does nothing. */
  rehearse(build: (ctx: RenderContext) => Rehearsal): void;
  /** The same for the system that is loaded but not on screen yet. */
  rehearseLoadedSystem(): void;
  /** Does one small part of the queued work. Call it once per frame while a short pause does no harm. False: all done. */
  prepareAhead(): boolean;
  /** Forgets the queued work. */
  stopPreparing(): void;
  /** For a sign that tells the player how sharp the picture is. */
  drawn(): DrawnPicture;
}

export function createRenderer(options: RendererOptions = {}): PreparingRenderer {
  return new SceneRenderer(options);
}

class SceneRenderer implements PreparingRenderer {
  private warmup: Warmup | null = null;
  private dropPrograms: (() => void) | null = null;
  private context: RenderContext | null = null;
  private chain: PostChain | null = null;
  private timer: GpuTimer | null = null;
  private transitView: TransitSceneView | null = null;
  private cruiseView: CruiseSceneView | null = null;
  private readonly transitPost = defaultPostParams();
  private readonly cruisePost = defaultPostParams();
  private readonly auto: AutoQuality;
  /** What the player asked for. The context holds what is drawn, which can be lower. */
  private chosen: QualitySettings | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private css = { width: 1, height: 1, dpr: 1 };
  private modeBlend = 0;
  private waiting: (() => void)[] = [];
  private lost = false;
  private frameMs = 0;
  private cpuMs = 0;

  constructor(private readonly options: RendererOptions) {
    this.auto = new AutoQuality(options.dynamicResolution !== false);
  }

  async init(canvas: HTMLCanvasElement, quality: QualitySettings): Promise<void> {
    if (this.context) throw new Error('GameRenderer.init was called twice');
    const renderer =
      this.options.renderer ??
      new WebGLRenderer({
        canvas,
        antialias: false,
        alpha: false,
        depth: false,
        stencil: false,
        powerPreference: 'high-performance',
      });
    renderer.toneMapping = NoToneMapping;
    renderer.info.autoReset = false;
    renderer.setPixelRatio(1);
    const context = createRenderContext(renderer, { ...quality });
    this.context = context;
    this.dropPrograms = keepPrograms(renderer);
    this.warmup = new Warmup(context);
    this.canvas = canvas;
    this.timer = new GpuTimer(renderer.getContext() as WebGL2RenderingContext);
    if (this.options.dynamicResolution !== false) context.bakes.measure();
    canvas.addEventListener('webglcontextlost', this.onLost);
    canvas.addEventListener('webglcontextrestored', this.onRestored);
    this.choose(quality);
    this.css = { width: canvas.clientWidth, height: canvas.clientHeight, dpr: 1 };
    const { transit, cruise } = this.options.debugViews
      ? { transit: null, cruise: null }
      : viewFactories();
    this.transitView = (transit ?? createDebugTransitView)(this.host(this.transitPost));
    this.cruiseView = (cruise ?? createDebugCruiseView)(this.host(this.cruisePost));
    this.applySize();
  }

  get transit(): TransitSceneView {
    if (!this.transitView) throw new Error('GameRenderer.init has not finished');
    return this.transitView;
  }
  get cruise(): CruiseSceneView {
    if (!this.cruiseView) throw new Error('GameRenderer.init has not finished');
    return this.cruiseView;
  }

  rehearse(build: (ctx: RenderContext) => Rehearsal): void {
    const { context } = this;
    if (context) this.warmup?.add(() => build(context));
  }
  rehearseLoadedSystem(): void {
    const { scene, camera } = this.transit;
    this.warmup?.add(() => ({ scene, camera, play() {}, dispose() {} }));
  }
  prepareAhead(): boolean {
    return !this.lost && !!this.warmup?.step();
  }
  stopPreparing(): void {
    this.warmup?.clear();
  }

  setQuality(quality: QualitySettings): void {
    if (!this.context) return;
    const { chosen } = this;
    if (chosen?.tier !== quality.tier || chosen.resolutionScale !== quality.resolutionScale)
      this.choose(quality);
    this.chosen = { ...quality };
    this.applyQuality();
    // Filters may have been switched, and a final filter can choose the world size.
    this.applySize();
  }

  resize(cssWidth: number, cssHeight: number, devicePixelRatio: number): void {
    this.css = { width: cssWidth, height: cssHeight, dpr: devicePixelRatio };
    this.auto.setDisplay(devicePixelRatio);
    this.applySize();
  }

  /** Transit and finale show the map camera, cruise the chase camera. Other modes keep the last view. */
  setMode(mode: GameMode): void {
    if (mode === 'cruise') this.setModeBlend(1);
    else if (mode === 'transit' || mode === 'finale') this.setModeBlend(0);
  }

  setModeBlend(t: number): void {
    const before = this.showsCruise;
    this.modeBlend = Math.min(1, Math.max(0, t));
    if (before !== this.showsCruise) this.chain?.resetAdaptation();
  }

  render(frame: FrameInfo): void {
    const { context } = this;
    if (!context || this.lost) return;
    for (const go of this.waiting.splice(0)) go();
    const start = performance.now();
    // This can replace the chain.
    this.trackTime(frame.dt * 1000);
    const { chain } = this;
    if (!chain) return;
    const view: SceneSource = this.showsCruise ? this.cruise : this.transit;
    context.shared.uTime.value = frame.time;
    context.renderer.info.reset();
    context.bakes.run(this.timer?.ms ?? null);
    this.timer?.begin();
    view.prepare?.(frame);
    chain.render(
      view.scene,
      view.camera,
      this.showsCruise ? this.cruisePost : this.transitPost,
      frame.dt,
    );
    this.timer?.end();
    this.cpuMs += TUNING.statsBlend * (performance.now() - start - this.cpuMs);
  }

  drawn(): DrawnPicture {
    const { css } = this;
    const { x, y } = this.context?.shared.uResolution.value ?? { x: 0, y: 0 };
    return {
      tier: this.auto.tier,
      isLowered: this.auto.isLowered,
      world: { width: x, height: y },
      screen: { width: Math.round(css.width * css.dpr), height: Math.round(css.height * css.dpr) },
    };
  }

  stats(): RenderStats {
    const info = this.context?.renderer.info.render;
    return {
      fps: this.frameMs > 0 ? 1000 / this.frameMs : 0,
      cpuMs: this.cpuMs,
      gpuMs: this.timer?.ms ?? null,
      drawCalls: info?.calls ?? 0,
      triangles: info?.triangles ?? 0,
      resolutionScale: this.auto.scale,
    };
  }

  dispose(): void {
    const { context, canvas } = this;
    canvas?.removeEventListener('webglcontextlost', this.onLost);
    canvas?.removeEventListener('webglcontextrestored', this.onRestored);
    this.warmup?.clear();
    this.transitView?.dispose();
    this.cruiseView?.dispose();
    this.chain?.dispose();
    this.timer?.dispose();
    this.dropPrograms?.();
    context?.bakes.dispose();
    if (context) {
      const { uBlueNoise, uBlackbodyLUT, uSpectrumLUT } = context.shared;
      for (const u of [uBlueNoise, uBlackbodyLUT, uSpectrumLUT]) u.value?.dispose();
    }
    if (context && !this.options.renderer) context.renderer.dispose();
    this.context = null;
    this.chain = null;
    this.timer = null;
    this.transitView = null;
    this.cruiseView = null;
  }

  private get showsCruise(): boolean {
    return this.modeBlend >= TUNING.cruiseFrom;
  }

  private host(post: PostParams): ViewHost {
    const self = this;
    return {
      ctx: this.context!,
      post,
      get modeBlend() {
        return self.modeBlend;
      },
      get aspect() {
        return self.css.width / Math.max(1, self.css.height);
      },
      nextFrame: this.options.spreadLoading
        ? () => new Promise((resolve) => this.waiting.push(resolve))
        : undefined,
    };
  }

  private choose(quality: QualitySettings): void {
    this.chosen = { ...quality };
    this.auto.choose(quality.tier, quality.resolutionScale);
    this.applyQuality();
    this.rebuildChain();
  }

  /** Views hold on to the context's quality object, so it is updated in place. */
  private applyQuality(): void {
    const { tier, isLowered } = this.auto;
    const chosen = this.chosen!;
    const painterly = chosen.painterly && !(isLowered && tier === 'low');
    Object.assign(this.context!.quality, chosen, { tier, painterly });
  }

  private rebuildChain(): void {
    if (this.lost) return;
    this.chain?.dispose();
    this.chain = new PostChain(this.context!);
  }

  private applySize(): void {
    const { context, chain, css } = this;
    if (!context || !chain) return;
    const tier = TIERS[context.quality.tier];
    const canvasDpr = Math.min(css.dpr, tier.maxCanvasDpr);
    const worldDpr = this.auto.density;
    const width = Math.max(1, Math.round(css.width * canvasDpr));
    const height = Math.max(1, Math.round(css.height * canvasDpr));
    // Assigning a canvas size clears it, so skip that when only the internal scale moved.
    const { domElement } = context.renderer;
    if (domElement.width !== width || domElement.height !== height)
      context.renderer.setSize(width, height, false);
    chain.setSize(css.width * worldDpr, css.height * worldDpr, width, height, canvasDpr);
    const aspect = css.width / Math.max(1, css.height);
    this.transitView?.resize?.(aspect, height);
    this.cruiseView?.resize?.(aspect, height);
  }

  private trackTime(ms: number): void {
    if (ms <= 0) return;
    this.frameMs = this.frameMs === 0 ? ms : this.frameMs + TUNING.statsBlend * (ms - this.frameMs);
    if (this.options.dynamicResolution === false || document.hidden) return;
    const change = this.auto.update(ms, this.timer?.ms ?? null);
    if (change === 'none') return;
    if (change === 'tier') {
      this.applyQuality();
      this.rebuildChain();
    }
    this.applySize();
  }

  private readonly onLost = () => {
    this.lost = true;
    this.warmup?.clear();
    // Deleting is harmless now, but an error once the restored context no longer owns these objects.
    this.chain?.dispose();
    this.timer?.dispose();
    this.chain = null;
    this.timer = null;
  };

  private readonly onRestored = () => {
    const { context } = this;
    if (!context) return;
    this.lost = false;
    this.timer = new GpuTimer(context.renderer.getContext() as WebGL2RenderingContext);
    if (this.options.dynamicResolution !== false) context.bakes.measure();
    this.chain = new PostChain(context);
    this.applySize();
    this.transitView?.contextRestored?.();
    this.cruiseView?.contextRestored?.();
  };
}
