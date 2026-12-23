import {
  type Group,
  HalfFloatType,
  LinearMipmapLinearFilter,
  Matrix3,
  Matrix4,
  type Mesh,
  MirroredRepeatWrapping,
  type Object3D,
  OrthographicCamera,
  type PerspectiveCamera,
  type RawShaderMaterial,
  type Scene,
  type Texture,
  Vector2,
  WebGLRenderTarget,
} from 'three';
import type { RenderContext } from '../core/types';
import floorFrag from './glsl/floor.frag.glsl?raw';
import { mix } from './path';
import { ScreenQuad } from './screen';

const TUNING = {
  /** How much more than the picture is filmed on each axis. The painting is not much larger than this. */
  spread: 1.6,
  maxSize: 3200,
  /**
   * Where the plane dissolves into the flight's sky, in picture heights from the point below the camera: when
   * looking straight down, and when level. The first keeps the whole picture, the second hides the painting's repeats.
   */
  fadeDown: [1.15, 3.2] as const,
  fadeLevel: [0.7, 1.9] as const,
  /** The same at the painting's own edges, as a share of its size. Beyond 1 it repeats, mirrored. */
  rimDown: [1.1, 1.4] as const,
  rimLevel: [0.45, 1] as const,
};

/** Films the painted backdrop once, a little more than the map shows, and lays it out as a plane. */
export class PaintedFloor {
  private target: WebGLRenderTarget | null = null;
  private painted: Object3D | null = null;
  private readonly quad: ScreenQuad<ReturnType<typeof uniforms>>;
  private readonly rotation = new Matrix4();

  constructor(order: number) {
    this.quad = new ScreenQuad('painted-floor', floorFrag, uniforms(), order);
  }

  get object(): Object3D {
    return this.quad.object;
  }

  /** Call right after the stage was drawn for its own camera. From here on the plane replaces the backdrop. */
  begin(scene: Scene, ctx: RenderContext): void {
    const backdrop = scene.getObjectByName('backdrop') as Group | undefined;
    if (!backdrop) return;
    const { renderer, shared } = ctx;
    const resolution = shared.uResolution.value;
    const { x, y } = resolution;
    const { spread, maxSize } = TUNING;
    const scale = Math.min(spread, maxSize / Math.max(x, y));
    this.target ??= new WebGLRenderTarget(2, 2, {
      type: HalfFloatType,
      depthBuffer: false,
      generateMipmaps: true,
      minFilter: LinearMipmapLinearFilter,
      wrapS: MirroredRepeatWrapping,
      wrapT: MirroredRepeatWrapping,
    });
    this.target.setSize(Math.round(x * scale), Math.round(y * scale));

    // Every layer keeps its own centre and shows `spread` times as much, so the middle lines up exactly.
    const spans: Vector2[] = [];
    backdrop.traverse((o) => {
      const span = ((o as Mesh).material as RawShaderMaterial | undefined)?.uniforms.uSpan?.value;
      if (span) spans.push(span);
    });
    for (const span of spans) span.multiplyScalar(spread);
    resolution.set(this.target.width, this.target.height);
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(backdrop, new OrthographicCamera());
    renderer.setRenderTarget(before);
    resolution.set(x, y);
    for (const span of spans) span.divideScalar(spread);

    this.painted = backdrop;
    this.quad.uniforms.tPainting.value = this.target.texture;
    this.quad.uniforms.uCover.value.set((spread * x) / Math.max(y, 1), spread);
    // The backdrop itself stays until the first `update`.
    this.quad.object.visible = false;
    scene.add(this.quad.object);
  }

  /**
   * `lens` is the tangent of half the vertical field of view; it may differ from the camera's.
   * `tilt` is 0 looking down, 1 looking level.
   */
  update(
    camera: PerspectiveCamera,
    lens: number,
    zoom: number,
    slideX: number,
    slideY: number,
    tilt: number,
    opacity: number,
  ): void {
    if (!this.painted) return;
    const u = this.quad.uniforms;
    u.uTan.value.set(lens * camera.aspect, lens);
    u.uView.value.setFromMatrix4(this.rotation.makeRotationFromQuaternion(camera.quaternion));
    u.uZoom.value = zoom;
    u.uSlide.value.set(slideX, slideY);
    const { fadeDown, fadeLevel, rimDown, rimLevel } = TUNING;
    u.uFade.value.set(mix(fadeDown[0], fadeLevel[0], tilt), mix(fadeDown[1], fadeLevel[1], tilt));
    u.uRim.value.set(mix(rimDown[0], rimLevel[0], tilt), mix(rimDown[1], rimLevel[1], tilt));
    u.uTorn.value = tilt;
    u.uOpacity.value = opacity;
    this.quad.object.visible = opacity > 0;
    this.painted.visible = false;
  }

  end(): void {
    if (this.painted) this.painted.visible = true;
    this.painted = null;
    this.quad.object.removeFromParent();
  }

  dispose(): void {
    this.end();
    this.quad.dispose();
    this.target?.dispose();
    this.target = null;
  }
}

const uniforms = () => ({
  tPainting: { value: null as Texture | null },
  uTan: { value: new Vector2(1, 1) },
  uView: { value: new Matrix3() },
  uCover: { value: new Vector2(1, 1) },
  uSlide: { value: new Vector2() },
  uZoom: { value: 1 },
  uFade: { value: new Vector2(...TUNING.fadeDown) },
  uRim: { value: new Vector2(...TUNING.rimDown) },
  uTorn: { value: 0 },
  uOpacity: { value: 1 },
});
