import {
  AddEquation,
  AdditiveBlending,
  BufferGeometry,
  Color,
  CustomBlending,
  Float32BufferAttribute,
  GLSL3,
  Group,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  MathUtils,
  Matrix3,
  Matrix4,
  Mesh,
  type Object3D,
  OneFactor,
  OneMinusSrcAlphaFactor,
  type PerspectiveCamera,
  PlaneGeometry,
  Points,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  SrcAlphaFactor,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  ZeroFactor,
} from 'three';
import type { QualityTier } from '@/contracts';
import { makeRng } from '@/core/prng';
import { TIERS } from '../../core/quality';
import type { BodyViewFrame, LightInfo, RenderContext } from '../../core/types';
import { type ApparentCone, apparentCone, coneBounds } from './cone';
import compositeFrag from './glsl/nebula-composite.frag.glsl?raw';
import compositeVert from './glsl/nebula-composite.vert.glsl?raw';
import light from './glsl/nebula-light.glsl?raw';
import marchFrag from './glsl/nebula-march.frag.glsl?raw';
import medium from './glsl/nebula-medium.glsl?raw';
import motesFrag from './glsl/nebula-motes.frag.glsl?raw';
import motesVert from './glsl/nebula-motes.vert.glsl?raw';
import rectVert from './glsl/nebula-rect.vert.glsl?raw';
import starsFrag from './glsl/nebula-stars.frag.glsl?raw';
import starsVert from './glsl/nebula-stars.vert.glsl?raw';
import stillFrag from './glsl/nebula-still.frag.glsl?raw';
import { type Cloud, type NebulaItem, resolveCloud } from './items';
import { LINE_TABLE_DEFINES, makeLineTable } from './lines';
import { makeNoiseVolume } from './noise-volume';
import { painterOf, STILL_STEPS, Stills, type Subject } from './still';

const TUNING = {
  /** The Low tier has no raymarch entry in TIERS (it allows billboards). These few steps are as cheap. */
  low: { scale: 0.25, steps: 12 },
  maxSteps: 64,
  minSteps: 8,
  /** Noise is drawn at full sharpness from this many steps up. */
  sharpSteps: 40,
  qualityRange: [0.5, 1] as const,
  /** Inside a hazard thick gas fills the screen, close and soft. So the march thins out from the first
   * distance (in cloud radii) to this share of its steps at the second. Scenery would turn grainy. */
  inside: { from: 1, full: 0.6, share: 0.6 },
  /** Draw after the sky and the stars, so that clouds dim them, and before other glowing things. */
  order: { stills: -801, clouds: -800, stars: -790, motes: -780 },
  /** Height of the picture of far clouds that dims the stars inside them, pixels. */
  thumb: 90,
  maxSolids: 4,
  /** Light from outside when the scene names none: the glow of the galactic centre, ahead and above. */
  fallbackLight: {
    direction: [0.25, 0.75, -0.6] as const,
    color: [1, 0.8, 0.6] as const,
    level: 0.45,
  },
  /** Outside stars light a cloud fully from within this many of its radii. */
  lightReach: 6,
  /** Air inside a cloud: starts at the first radius (in cloud radii), full at the second. */
  veil: { from: 0.95, full: 0.45, opacity: 0.1, level: 0.35, hazardOpacity: 0.22 },
  motes: { count: 700, brightness: [0.25, 1.4] as const, level: 1.5, seed: 77 },
  referenceHeight: 1080,
};
const STAR_DEFINES = {
  SIZE_MIN: '7.0',
  SIZE_GAIN: '15.0',
  SIZE_MAX: '110.0',
  CORE_PX: '1.5',
  HALO: '0.09',
  NEAR_FADE: '15.0',
};
const MOTE_DEFINES = {
  BOX: '170.0',
  STREAK: '5.0',
  NEAR_FADE: '5.0',
  WIDTH: '0.16',
  LONG_PX: '14.0',
};
/** GUARD in world units: anything nearer than this, such as the ship, is drawn in front of every cloud. */
const COMPOSITE_DEFINES = {
  GUARD: '60.0',
  FAR: '1e9',
  /** Share of a cloud's radius where its gas starts to be thick enough to see. */
  FIRST_GAS: '0.9',
};

/** One cloud over another. */
const DIMMING = {
  depthTest: false,
  depthWrite: false,
  transparent: true,
  // Light adds up, and what was already there is dimmed by what the cloud lets through.
  blending: CustomBlending,
  blendEquation: AddEquation,
  blendSrc: OneFactor,
  blendDst: SrcAlphaFactor,
  blendSrcAlpha: ZeroFactor,
  blendDstAlpha: SrcAlphaFactor,
} as const;

/** Clouds over the scene: alpha is what they hide, also for the stars that are drawn later. */
const OVER = {
  blending: CustomBlending,
  blendEquation: AddEquation,
  blendSrc: OneFactor,
  blendDst: OneMinusSrcAlphaFactor,
} as const;

export interface SolidSphere {
  /** World position at rest. */
  position: Vector3;
  radius: number;
}

export interface NebulaField {
  /** Add to the scene. Draws over everything rendered before it: render the sky and the stars first. */
  readonly object: Object3D;
  /** Call after the camera and `setRelativity`. */
  update(frame: BodyViewFrame): void;
  /** Renders the clouds offscreen. Call once per frame, after `update` and before the main pass. */
  prepare(): void;
  /** Rogue planets and other large solid bodies, so that clouds pass correctly in front of and behind them. */
  setSolids(solids: readonly SolidSphere[]): void;
  /** 0.5..1. Fewer steps under load. */
  setQualityScale(scale: number): void;
  /** Steps along each ray at the moment. */
  readonly steps: number;
  /** The GPU context was lost, and with it what was painted. */
  contextRestored(): void;
  /** Light that gets through the clouds is in the alpha channel. Valid after `prepare`. */
  readonly texture: WebGLRenderTarget['texture'];
  dispose(): void;
}

export const marchSettings = (tier: QualityTier): { scale: number; steps: number } =>
  TIERS[tier].nebula ?? TUNING.low;

interface Slot extends Subject {
  cloud: Cloud;
  distance: number;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function createNebulaField(ctx: RenderContext, items: readonly NebulaItem[]): NebulaField {
  return new Field(ctx, items.map(resolveCloud));
}

class Field implements NebulaField {
  readonly object = new Group();
  private readonly offscreen = new Scene();
  private readonly noise = makeNoiseVolume();
  private readonly target: WebGLRenderTarget;
  /** Clouds that are stills stand in the scene themselves, as sharp as it is. This is a very small picture of them. */
  private readonly thumb: WebGLRenderTarget;
  private readonly laid = new Group();
  /** Nothing is marched, and the target says so. */
  private isClear = false;
  private readonly triangle = new BufferGeometry();
  private readonly slots: Slot[];
  private readonly stills: Stills;
  /** The clouds on screen that may be stills. */
  private readonly far: Slot[] = [];
  private readonly composite: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly stars: Points<BufferGeometry, ShaderMaterial> | null;
  private readonly motes: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly lightDirs = [new Vector3(), new Vector3()];
  private readonly lightColors = [new Color(), new Color()];
  private readonly solidUniform = Array.from({ length: TUNING.maxSolids }, () => new Vector4());
  private solids: readonly SolidSphere[] = [];
  private solidCount = 0;
  private camera: PerspectiveCamera | null = null;
  private readonly cone: ApparentCone = { dir: new Vector3(), half: 0 };
  private readonly offset = new Vector3();
  private readonly veil = new Color();
  private readonly clearColor = new Color();
  private qualityScale = 1;

  constructor(
    private readonly ctx: RenderContext,
    clouds: readonly Cloud[],
  ) {
    ctx.registerChunk('nebula-medium', medium);
    ctx.registerChunk('nebula-light', light);
    this.stills = new Stills(this.triangle, () => ctx.quality.tier);
    this.object.name = 'nebulae';
    this.target = new WebGLRenderTarget(2, 2, {
      type: HalfFloatType,
      format: RGBAFormat,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      depthBuffer: false,
    });
    this.thumb = this.target.clone();
    this.triangle.setAttribute(
      'position',
      new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3),
    );
    this.triangle.setIndex([0, 1, 2, 0, 2, 3]);
    this.slots = clouds.map((cloud) => {
      const mesh = this.makeCloud(cloud);
      const painter = painterOf(mesh.material);
      return { cloud, mesh, laid: this.makeLaid(mesh.material), painter, still: null, distance: 0 };
    });
    for (const { mesh, laid } of this.slots) {
      this.offscreen.add(mesh);
      this.laid.add(laid);
    }
    this.composite = this.makeComposite();
    this.stars = this.makeStars(clouds);
    this.motes = this.makeMotes();
    this.object.add(this.laid, this.composite, this.motes);
    if (this.stars) this.object.add(this.stars);
  }

  get texture() {
    return this.target.texture;
  }

  get steps(): number {
    const { steps } = marchSettings(this.ctx.quality.tier);
    return Math.max(TUNING.minSteps, Math.round(steps * this.qualityScale));
  }

  setQualityScale(scale: number): void {
    const [lo, hi] = TUNING.qualityRange;
    this.qualityScale = Math.min(hi, Math.max(lo, scale));
  }

  setSolids(solids: readonly SolidSphere[]): void {
    this.solids = solids;
  }

  update(frame: BodyViewFrame): void {
    const camera = frame.camera as PerspectiveCamera;
    this.camera = camera;
    camera.updateMatrixWorld();
    const { shared } = this.ctx;
    const eye = shared.uRelCamPos.value;
    this.pickSolids(eye);
    const allSteps = this.steps;
    const { inside } = TUNING;
    const height = shared.uResolution.value.y * marchSettings(this.ctx.quality.tier).scale;
    const footprint = 2 / (camera.projectionMatrix.elements[5]! * Math.max(1, height));

    this.far.length = 0;
    for (const slot of this.slots) {
      const { cloud, mesh, laid } = slot;
      laid.visible = false;
      const u = mesh.material.uniforms;
      this.offset.subVectors(cloud.center, eye);
      slot.distance = this.offset.length();
      apparentCone(
        this.offset,
        cloud.radius,
        shared.uRelBetaDir.value,
        shared.uRelBeta.value,
        this.cone,
      );
      mesh.visible = coneBounds(this.cone, camera, u.uRect!.value as Vector4);
      if (!mesh.visible) continue;
      const scale = 1 / cloud.radius;
      (u.uOrigin!.value as Vector3)
        .copy(this.offset)
        .multiplyScalar(-scale)
        .applyMatrix3(cloud.toLocal);
      const depth = MathUtils.smoothstep(
        inside.from - slot.distance / cloud.radius,
        0,
        inside.from - inside.full,
      );
      const steps = Math.max(
        TUNING.minSteps,
        Math.round(allSteps * MathUtils.lerp(1, cloud.hazard ? inside.share : 1, depth)),
      );
      u.uSteps!.value = steps;
      u.uFootprint!.value = footprint;
      u.uSoften!.value = Math.max(0, Math.log2(TUNING.sharpSteps / steps));
      this.lightCloud(cloud, frame.lights, u.uLight!.value, u.uLightColor!.value);
      const local = u.uOccluder!.value as Vector4[];
      for (let i = 0; i < this.solidCount; i++) {
        const s = this.solidUniform[i]!;
        this.offset
          .set(s.x, s.y, s.z)
          .add(eye)
          .sub(cloud.center)
          .multiplyScalar(scale)
          .applyMatrix3(cloud.toLocal);
        local[i]!.set(this.offset.x, this.offset.y, this.offset.z, s.w * scale);
      }
      u.uOccluders!.value = this.solidCount;
      if (!Stills.isFar(u.uOrigin!.value) || this.isCut(cloud, eye)) continue;
      this.far.push(slot);
      if (!slot.still) continue;
      mesh.visible = false;
      laid.visible = true;
    }
    // Far to near, so that near clouds cover far ones.
    this.slots.sort((a, b) => b.distance - a.distance);
    this.slots.forEach((slot, i) => {
      slot.mesh.renderOrder = i;
      slot.laid.renderOrder = TUNING.order.stills + i / this.slots.length;
    });

    const c = this.composite.material.uniforms;
    const spheres = c.uCloud!.value as Vector4[];
    this.slots.forEach(({ cloud }, i) => {
      const { x, y, z } = this.offset.subVectors(cloud.center, eye);
      spheres[i]!.set(x, y, z, cloud.radius);
    });
    const m = camera.projectionMatrix.elements;
    (c.uDepth!.value as Vector2).set(m[10]!, m[14]!);
    const firstGas = Number(COMPOSITE_DEFINES.FIRST_GAS);
    for (const { cloud, laid, distance } of this.slots) {
      // Its gas begins here. What is nearer, such as a rock, hides it, and it dims what is farther away.
      const front = Math.max(Number(COMPOSITE_DEFINES.GUARD), distance - firstGas * cloud.radius);
      laid.material.uniforms.uDepthAt!.value = Math.min(m[14]! / front - m[10]!, 1);
    }
    camera.getWorldDirection(c.uForward!.value as Vector3);
    c.uSolids!.value = this.solidCount;
    (c.uUnproject!.value as Matrix4)
      .copy(camera.matrixWorld)
      .setPosition(0, 0, 0)
      .multiply(camera.projectionMatrixInverse);
    this.updateAir(c);
    // With no cloud to march and no air of one around the ship there is nothing to lay over the scene.
    this.composite.visible = c.uVeilOpacity!.value > 0 || this.slots.some((s) => s.mesh.visible);
    if (this.stars)
      this.stars.material.uniforms.uPixelScale!.value =
        shared.uResolution.value.y / TUNING.referenceHeight;
  }

  prepare(): void {
    const { camera, ctx, target } = this;
    if (!camera || !this.object.visible) return;
    const { renderer, shared } = ctx;
    const { scale } = marchSettings(ctx.quality.tier);
    const width = Math.max(2, Math.ceil(shared.uResolution.value.x * scale));
    const height = Math.max(2, Math.ceil(shared.uResolution.value.y * scale));
    if (target.width !== width || target.height !== height) {
      target.setSize(width, height);
      this.isClear = false;
    }

    const before = renderer.getRenderTarget();
    const autoClear = renderer.autoClear;
    renderer.getClearColor(this.clearColor);
    const clearAlpha = renderer.getClearAlpha();
    renderer.autoClear = false;
    renderer.setClearColor(0x000000, 1);
    this.stills.paint(renderer, camera, this.far);
    const isMarching = this.slots.some((s) => s.mesh.visible);
    if (isMarching || !this.isClear) {
      renderer.setRenderTarget(target);
      renderer.clear(true, false, false);
      if (isMarching) renderer.render(this.offscreen, camera);
      this.isClear = !isMarching;
    }
    this.drawThumb(camera, width / height);
    renderer.setRenderTarget(before);
    renderer.setClearColor(this.clearColor, clearAlpha);
    renderer.autoClear = autoClear;
  }

  contextRestored(): void {
    this.isClear = false;
    this.stills.forget(this.slots);
  }

  dispose(): void {
    this.object.removeFromParent();
    this.stills.dispose(this.slots);
    this.noise.dispose();
    this.target.dispose();
    this.thumb.dispose();
    this.triangle.dispose();
    for (const { mesh } of this.slots) {
      mesh.material.uniforms.uLines!.value?.dispose();
      mesh.material.dispose();
    }
    this.composite.material.dispose();
    this.stars?.geometry.dispose();
    this.stars?.material.dispose();
    this.motes.geometry.dispose();
    this.motes.material.dispose();
  }

  /** Nearest solid bodies, relative to the camera. */
  private pickSolids(eye: Vector3): void {
    const near = this.solids
      .map((s) => ({ s, d: s.position.distanceTo(eye) - s.radius }))
      .sort((a, b) => a.d - b.d)
      .slice(0, TUNING.maxSolids);
    this.solidCount = near.length;
    near.forEach(({ s }, i) => {
      const { x, y, z } = this.offset.subVectors(s.position, eye);
      this.solidUniform[i]!.set(x, y, z, s.radius);
    });
  }

  /** What the far clouds hide, for the stars born inside them. */
  private drawThumb(camera: PerspectiveCamera, aspect: number): void {
    if (!this.stars) return;
    const { renderer } = this.ctx;
    const { thumb } = this;
    const width = Math.ceil(TUNING.thumb * aspect);
    if (thumb.width !== width) thumb.setSize(width, TUNING.thumb);
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(thumb);
    renderer.clear(true, false, false);
    if (this.slots.some((s) => s.laid.visible))
      renderer.render(this.laid as unknown as Scene, camera);
  }

  /** Whether a solid body stands in a cloud or before it. A still knows nothing of those, so the cloud is marched. */
  private isCut({ center, radius }: Cloud, eye: Vector3): boolean {
    const toCloud = this.offset.subVectors(center, eye);
    const away = toCloud.length();
    for (let i = 0; i < this.solidCount; i++) {
      const { x, y, z, w } = this.solidUniform[i]!;
      const distance = Math.hypot(x, y, z);
      if (distance - w > away + radius) continue;
      if (distance <= w) return true;
      const cos = (x * toCloud.x + y * toCloud.y + z * toCloud.z) / (distance * away);
      const apart = Math.acos(MathUtils.clamp(cos, -1, 1));
      if (apart < Math.asin(w / distance) + Math.asin(Math.min(1, radius / away))) return true;
    }
    return false;
  }

  private lightCloud(
    cloud: Cloud,
    lights: readonly LightInfo[],
    dirs: Vector3[],
    colors: Color[],
  ): void {
    for (let i = 0; i < 2; i++) {
      const light = lights[i];
      const dir = this.lightDirs[i]!;
      const color = this.lightColors[i]!;
      if (light) {
        dir.subVectors(light.position, cloud.center);
        const reach = dir.length() / (cloud.radius * TUNING.lightReach);
        color.copy(light.color).multiplyScalar(light.intensity / (1 + reach * reach));
        dir.normalize();
      } else if (i === 0) {
        const { direction, color: rgb, level } = TUNING.fallbackLight;
        dir.set(...direction).normalize();
        color.setRGB(...rgb).multiplyScalar(level);
      } else {
        color.setRGB(0, 0, 0);
      }
      dirs[i]!.copy(dir).applyMatrix3(cloud.toLocal);
      colors[i]!.copy(color);
    }
  }

  /** Haze and flecks while the camera is inside a cloud. Both start from nothing at its edge. */
  private updateAir(c: ShaderMaterial['uniforms']): void {
    const { from, full, opacity, level, hazardOpacity } = TUNING.veil;
    let amount = 0;
    let haze = 0;
    this.veil.setRGB(0, 0, 0);
    for (const { cloud, distance } of this.slots) {
      const inside = 1 - smooth(full, from, distance / cloud.radius);
      if (inside <= 0) continue;
      const dense = cloud.hazard || cloud.kind === 'dark';
      const share = inside * (dense ? hazardOpacity : opacity);
      this.veil.lerp(cloud.colors.body, share / (haze + share));
      haze = haze + share - haze * share;
      amount = Math.max(amount, inside);
    }
    (c.uVeil!.value as Color).copy(this.veil).multiplyScalar(level);
    c.uVeilOpacity!.value = haze;
    const m = this.motes.material.uniforms;
    this.motes.visible = amount > 0;
    m.uAmount!.value = amount * TUNING.motes.level;
    (m.uTint!.value as Color).copy(this.veil).addScalar(0.12);
    const size = this.ctx.shared.uResolution.value;
    (m.uPixel!.value as Vector2).set(2 / size.x, 2 / size.y);
  }

  private makeCloud(cloud: Cloud): Mesh<BufferGeometry, ShaderMaterial> {
    const { ctx } = this;
    const { hot, skin, body, dust } = cloud.colors;
    const material = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: rectVert,
      fragmentShader: ctx.glsl(marchFrag),
      defines: {
        ...cloud.defines,
        ...LINE_TABLE_DEFINES,
        MAX_STEPS: String(Math.max(TUNING.maxSteps, STILL_STEPS)),
      },
      uniforms: {
        ...ctx.shared,
        uNoise: { value: this.noise },
        uRect: { value: new Vector4(-1, -1, 1, 1) },
        uSeed: { value: cloud.seed },
        uStretch: { value: cloud.stretch },
        uStar: {
          value: new Vector4(
            cloud.starLocal.x,
            cloud.starLocal.y,
            cloud.starLocal.z,
            cloud.starReach,
          ),
        },
        uOrigin: { value: new Vector3() },
        uToLocal: { value: cloud.toLocal },
        uIsStill: { value: false },
        uSteps: { value: 1 },
        uFootprint: { value: 0 },
        uSoften: { value: 0 },
        uLight: { value: [new Vector3(), new Vector3()] },
        uLightColor: { value: [new Color(), new Color()] },
        uOccluder: { value: Array.from({ length: TUNING.maxSolids }, () => new Vector4()) },
        uOccluders: { value: 0 },
        uHot: { value: hot },
        uSkin: { value: skin },
        uBody: { value: body },
        uDust: { value: dust },
        uLightK: { value: cloud.lightK },
        uGain: { value: cloud.gain },
        uLines: { value: cloud.glowing ? makeLineTable([hot, skin, body]) : null },
      },
      ...DIMMING,
    });
    const mesh = new Mesh(this.triangle, material);
    mesh.frustumCulled = false;
    return mesh;
  }

  private makeLaid({ uniforms, defines }: ShaderMaterial): Mesh<BufferGeometry, ShaderMaterial> {
    const material = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: rectVert,
      fragmentShader: this.ctx.glsl(stillFrag),
      defines: { ...defines },
      uniforms: {
        ...uniforms,
        uDepthAt: { value: 0 },
        uFrom: { value: new Vector3() },
        uAxes: { value: new Matrix3() },
        uWide: { value: 1 },
        uGlow: { value: null },
        uRim: { value: null },
      },
      depthWrite: false,
      transparent: true,
      ...OVER,
    });
    const mesh = new Mesh(this.triangle, material);
    mesh.frustumCulled = false;
    return mesh;
  }

  private makeComposite(): Mesh<BufferGeometry, ShaderMaterial> {
    const material = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: compositeVert,
      fragmentShader: this.ctx.glsl(compositeFrag),
      defines: { ...COMPOSITE_DEFINES, CLOUDS: String(Math.max(1, this.slots.length)) },
      uniforms: {
        ...this.ctx.shared,
        uClouds: { value: this.target.texture },
        uSolid: { value: this.solidUniform },
        uSolids: { value: 0 },
        uVeil: { value: new Color() },
        uVeilOpacity: { value: 0 },
        uCloud: {
          value: Array.from({ length: Math.max(1, this.slots.length) }, () => new Vector4()),
        },
        uDepth: { value: new Vector2() },
        uForward: { value: new Vector3() },
        uUnproject: { value: new Matrix4() },
      },
      depthWrite: false,
      transparent: true,
      ...OVER,
    });
    const mesh = new Mesh(this.triangle, material);
    mesh.name = 'nebula-composite';
    mesh.frustumCulled = false;
    mesh.renderOrder = TUNING.order.clouds;
    return mesh;
  }

  private makeStars(clouds: readonly Cloud[]): Points<BufferGeometry, ShaderMaterial> | null {
    const stars = clouds.flatMap((c) => c.stars);
    if (stars.length === 0) return null;
    const geometry = new BufferGeometry();
    geometry.setAttribute(
      'position',
      new Float32BufferAttribute(
        stars.flatMap((s) => s.position.toArray()),
        3,
      ),
    );
    geometry.setAttribute(
      'aLight',
      new Float32BufferAttribute(
        stars.flatMap((s) => [s.tempK, s.flux]),
        2,
      ),
    );
    const material = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: this.ctx.glsl(starsVert),
      fragmentShader: starsFrag,
      defines: STAR_DEFINES,
      uniforms: {
        ...this.ctx.shared,
        uClouds: { value: this.target.texture },
        uStills: { value: this.thumb.texture },
        uPixelScale: { value: 1 },
      },
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const points = new Points(geometry, material);
    points.name = 'nebula-stars';
    points.frustumCulled = false;
    points.renderOrder = TUNING.order.stars;
    return points;
  }

  private makeMotes(): Mesh<InstancedBufferGeometry, ShaderMaterial> {
    const { count, brightness, seed } = TUNING.motes;
    const total = Math.round(count * TIERS[this.ctx.quality.tier].particles);
    const rng = makeRng(seed);
    const mote = new Float32Array(total * 4);
    for (let i = 0; i < total; i++)
      mote.set([rng.float(), rng.float(), rng.float(), rng.range(...brightness)], i * 4);
    const quad = new PlaneGeometry(1, 1);
    const geometry = new InstancedBufferGeometry();
    geometry.index = quad.index;
    geometry.setAttribute('position', quad.getAttribute('position'));
    geometry.setAttribute('uv', quad.getAttribute('uv'));
    geometry.setAttribute('aMote', new InstancedBufferAttribute(mote, 4));
    geometry.instanceCount = total;
    const material = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: this.ctx.glsl(motesVert),
      fragmentShader: motesFrag,
      defines: MOTE_DEFINES,
      uniforms: {
        ...this.ctx.shared,
        uTint: { value: new Color() },
        uAmount: { value: 0 },
        uPixel: { value: new Vector2(1, 1) },
      },
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new Mesh(geometry, material);
    mesh.name = 'nebula-motes';
    mesh.frustumCulled = false;
    mesh.renderOrder = TUNING.order.motes;
    mesh.visible = false;
    return mesh;
  }
}
