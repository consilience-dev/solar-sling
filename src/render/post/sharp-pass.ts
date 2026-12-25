import {
  AddEquation,
  type Camera,
  CustomBlending,
  DepthTexture as DepthPicture,
  DepthStencilFormat,
  type DepthTexture,
  HalfFloatType,
  type IUniform,
  type Light,
  type Object3D,
  OneFactor,
  OneMinusSrcAlphaFactor,
  type PerspectiveCamera,
  type Scene,
  type Texture,
  UnsignedInt248Type,
  Vector2,
  Vector3,
  WebGLRenderTarget,
} from 'three';
import { OVERLAY_LAYER } from '../core/overlay';
import { FRONT_LAYER, SHARP_LAYER, type SharpBounds, STAR_LAYER } from '../core/sharp';
import type { RenderContext } from '../core/types';
import { CoverBlending } from './cover';
import { FullscreenPass } from './fullscreen';
import merge from './ship-merge.glsl?raw';

const TUNING = {
  samples: 4,
  /** The ship's picture grows in steps of so many pixels, so that it is not made anew in every frame. */
  step: 256,
  /** It shrinks again when less than this share of it was needed for so many frames. */
  roomy: 0.5,
  idleFrames: 120,
};

/** What is in a scene, besides the world. */
export interface Survey {
  hasMarks: boolean;
  hasStars: boolean;
  sharp: SharpBounds[];
}

/** One walk through the scene for all that the chain wants to know of it. */
export function survey(scene: Object3D): Survey {
  const found: Survey = { hasMarks: false, hasStars: false, sharp: [] };
  scene.traverseVisible((o) => {
    if (o.userData.sharp) found.sharp.push(o.userData.sharp as SharpBounds);
    // What lights the world lights the ship.
    if ((o as Light).isLight) o.layers.enable(SHARP_LAYER);
    if (!('material' in o)) return;
    if (o.layers.isEnabled(OVERLAY_LAYER)) found.hasMarks = true;
    if (o.layers.isEnabled(STAR_LAYER)) found.hasStars = true;
  });
  return found;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Shares of the picture, 0 to 1, that a ball covers along one axis, exactly. `slope` is the tangent at the picture's edge. */
function span(aside: number, ahead: number, reach: number, slope: number): [number, number] {
  const square = ahead * ahead - reach * reach;
  // It reaches the plane of the eye.
  if (ahead <= reach) return [0, 1];
  const root = reach * Math.sqrt(aside * aside + square);
  return [-1, 1].map((side) => 0.5 + (aside * ahead + side * root) / square / slope / 2) as [
    number,
    number,
  ];
}

const middle = new Vector3();

/** The pixels of the canvas in which a ball is seen, or null if there are none. */
export function screenRect(
  at: Vector3,
  reach: number,
  camera: PerspectiveCamera,
  canvas: { width: number; height: number },
): Rect | null {
  middle.copy(at).applyMatrix4(camera.matrixWorldInverse);
  const ahead = -middle.z;
  if (ahead < -reach) return null;
  const { elements } = camera.projectionMatrix;
  const [x0, x1] = span(middle.x, ahead, reach, 1 / elements[0]!);
  const [y0, y1] = span(middle.y, ahead, reach, 1 / elements[5]!);
  const clip = (t: number, size: number) => Math.min(size, Math.max(0, t * size));
  const left = Math.floor(clip(x0, canvas.width));
  const right = Math.ceil(clip(x1, canvas.width));
  const low = Math.floor(clip(y0, canvas.height));
  const high = Math.ceil(clip(y1, canvas.height));
  if (right <= left || high <= low) return null;
  return { x: left, y: low, width: right - left, height: high - low };
}

/**
 * Draws the point stars and the ship at canvas size, linear HDR with cover in alpha. The ship has a picture of its own,
 * no larger than it needs, because only it needs smooth edges and depth.
 */
export class SharpPass {
  private readonly all = new WebGLRenderTarget(2, 2, { type: HalfFloatType, depthBuffer: false });
  private readonly ship = new WebGLRenderTarget(2, 2, {
    type: HalfFloatType,
    samples: TUNING.samples,
    stencilBuffer: true,
    resolveStencilBuffer: false,
    depthTexture: new DepthPicture(2, 2, UnsignedInt248Type),
  });
  private readonly merge;
  private readonly cover: CoverBlending;
  private readonly at = new Vector3();
  private canvas = { width: 2, height: 2 };
  private idle = 0;

  constructor(private readonly ctx: RenderContext) {
    this.ship.depthTexture!.format = DepthStencilFormat;
    this.cover = CoverBlending.of(ctx.renderer);
    this.merge = new FullscreenPass(
      ctx.glsl(merge),
      {
        tShip: { value: this.ship.texture } as IUniform<Texture>,
        tShipDepth: { value: this.ship.depthTexture },
        tWorldDepth: { value: null } as IUniform<DepthTexture | null>,
        uOrigin: { value: new Vector2() },
        uCanvas: { value: new Vector2() },
        uMiddle: { value: 1 },
      },
      {
        transparent: true,
        blending: CustomBlending,
        blendEquation: AddEquation,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
      },
    );
  }

  get texture(): Texture {
    return this.all.texture;
  }

  setSize(width: number, height: number): void {
    this.canvas = { width, height };
    // Nothing is made before there is something to draw.
    if (this.all.width > 2) this.all.setSize(width, height);
  }

  /** Draws the world without what is sharp. Its alpha is then how much of the far sky is hidden. */
  world(scene: Scene, camera: Camera): void {
    const { renderer } = this.ctx;
    const { shadowMap } = renderer;
    const own = shadowMap.render;
    // The ship is not in this picture, but its shadow is.
    shadowMap.render = (lights, root, eye) => {
      const { mask } = eye.layers;
      eye.layers.enable(SHARP_LAYER);
      own.call(shadowMap, lights, root, eye);
      eye.layers.mask = mask;
    };
    try {
      this.cover.during(() => renderer.render(scene, camera));
    } finally {
      shadowMap.render = own;
    }
  }

  /** `world` holds the world's picture and its depth. Call it with the scene as `world` has just drawn it. */
  render(
    scene: Scene,
    camera: Camera,
    { hasStars, sharp }: Survey,
    world: WebGLRenderTarget,
  ): void {
    const { renderer, shared } = this.ctx;
    const { width, height } = this.canvas;
    const { all } = this;
    if (all.width !== width || all.height !== height) all.setSize(width, height);
    const { background, matrixWorldAutoUpdate } = scene;
    const { mask } = camera.layers;
    const { autoUpdate } = renderer.shadowMap;
    const { x, y } = shared.uResolution.value;
    scene.background = null;
    scene.matrixWorldAutoUpdate = false;
    renderer.shadowMap.autoUpdate = false;
    shared.uResolution.value.set(width, height);
    this.cover.during(() => {
      renderer.setRenderTarget(all);
      if (hasStars) {
        shared.uCover.value = world.texture;
        camera.layers.set(STAR_LAYER);
        renderer.render(scene, camera);
        shared.uCover.value = null;
      } else renderer.clear();
      for (const bounds of sharp) this.drawShip(scene, camera, bounds, world);
    });
    shared.uResolution.value.set(x, y);
    renderer.shadowMap.autoUpdate = autoUpdate;
    scene.background = background;
    scene.matrixWorldAutoUpdate = matrixWorldAutoUpdate;
    camera.layers.mask = mask;
  }

  private drawShip(
    scene: Scene,
    camera: Camera,
    bounds: SharpBounds,
    world: WebGLRenderTarget,
  ): void {
    const { renderer } = this.ctx;
    const { ship, all, canvas, at } = this;
    at.setFromMatrixPosition(bounds.middle.matrixWorld);
    const isPerspective = (camera as PerspectiveCamera).isPerspectiveCamera;
    const rect = isPerspective
      ? screenRect(at, bounds.reach, camera as PerspectiveCamera, canvas)
      : { x: 0, y: 0, ...canvas };
    if (!rect) return;
    this.fit(rect);
    // The picture is a window on the canvas: the projection stays that of the whole.
    ship.viewport.set(-rect.x, -rect.y, canvas.width, canvas.height);
    camera.layers.set(SHARP_LAYER);
    camera.layers.enable(FRONT_LAYER);
    renderer.setRenderTarget(ship);
    renderer.render(scene, camera);

    const u = this.merge.uniforms;
    u.tWorldDepth.value = world.depthTexture;
    u.uOrigin.value.set(rect.x, rect.y);
    u.uCanvas.value.set(canvas.width, canvas.height);
    u.uMiddle.value = Math.min(1, Math.max(0, 0.5 + 0.5 * at.project(camera).z));
    all.scissor.set(rect.x, rect.y, rect.width, rect.height);
    all.scissorTest = true;
    this.merge.render(renderer, all);
    all.scissorTest = false;
  }

  private fit({ width, height }: Rect): void {
    const { ship } = this;
    const round = (x: number) => Math.ceil(x / TUNING.step) * TUNING.step;
    const [w, h] = [round(width), round(height)];
    const isRoomy = w * h < TUNING.roomy * ship.width * ship.height;
    this.idle = isRoomy ? this.idle + 1 : 0;
    if (this.idle > TUNING.idleFrames) {
      this.idle = 0;
      ship.setSize(w, h);
    } else if (w > ship.width || h > ship.height)
      ship.setSize(Math.max(w, ship.width), Math.max(h, ship.height));
  }

  dispose(): void {
    for (const target of [this.all, this.ship]) target.dispose();
    this.ship.depthTexture?.dispose();
    this.merge.dispose();
  }
}
