import {
  AddEquation,
  type BufferGeometry,
  type Camera,
  Color,
  type CubeTexture,
  CustomBlending,
  DoubleSide,
  GLSL3,
  Group,
  type IUniform,
  type Material,
  Matrix3,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  OneFactor,
  OneMinusSrcAlphaFactor,
  type OrthographicCamera,
  type PerspectiveCamera,
  PlaneGeometry,
  ShaderMaterial,
  type Texture,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import type { BlackHoleVisual, BodySpec, QualityTier } from '@/contracts';
import { derive, makeRng } from '@/core/prng';
import type { BodyView, BodyViewFrame, RenderContext } from '../../core/types';
import { installRelativityLUTs } from '../../relativity/uniforms';
import { FrameCapture } from './frameCapture';
import { makeGasTexture } from './gasTexture';
import { SHADOW_RADIUS } from './geodesic';
import disc from './glsl/disc.glsl?raw';
import holeFrag from './glsl/hole.frag.glsl?raw';
import holeVert from './glsl/hole.vert.glsl?raw';
import jetFrag from './glsl/jet.frag.glsl?raw';
import jetVert from './glsl/jet.vert.glsl?raw';
import trace from './glsl/trace.glsl?raw';

export type LensKind = 'screen' | 'cube';

export interface BlackHoleView extends BodyView {
  /**
   * What lies behind the hole. Left alone, the view copies the sky as it is before any body
   * is drawn and bends that. Zones, ships and planets stay where they are.
   * Pass a texture to use your own: 'screen' covers the frame being drawn, 'cube' is a rest-frame
   * sky. `(null, 'screen')` returns to the automatic copy, `(null, 'cube')` to a built-in star field.
   */
  setLensSource(tex: Texture | null, kind: LensKind): void;
  /**
   * How far behind the hole the scenery is, in horizon radii. Infinity for a sky. Only the 'screen'
   * source uses it. The default is Infinity in perspective and a small depth in the Transit map.
   */
  setLensDepth(depth: number | null): void;
}

/** For a hole that is flown past closely, in perspective: one version at every distance, drawn all round the observer. */
export interface NearHole {
  /** Rays to draw it on: x from the middle (0) to the edge (1), y the angle round it. */
  cap: BufferGeometry;
  /** What lies behind everything, as this frame shows it, and the sky at rest for light from outside the frame. */
  frame(): Texture;
  sky(): CubeTexture | null;
  /** Seconds for one turn of the gas at the horizon radius. */
  orbitSeconds: number;
}

/** Lengths are in horizon radii unless noted. */
const TUNING = {
  /** Light-path steps, and gas samples per step in the thick flow. */
  steps: { low: 10, medium: 16, high: 24, ultra: 32 } satisfies Record<QualityTier, number>,
  /** From near by a kink between two steps is as wide as the ship. */
  nearSteps: { low: 20, medium: 28, high: 40, ultra: 48 } satisfies Record<QualityTier, number>,
  thickSamples: { low: 2, medium: 2, high: 2, ultra: 3 } satisfies Record<QualityTier, number>,
  /** Half size of the picture, and the least room it leaves around the disc. */
  extent: 14,
  extentPerDisc: 1.5,
  /** Shadow diameter in pixels where the far version hands over to the traced one. */
  lod: { fromPx: 48, toPx: 56 },
  /** Fine enough that aberration can curve the picture's outline. */
  segments: 24,
  /** Light from behind the observer starts to bend between these distances, in half sizes of the picture. */
  surround: [0.6, 1] as const,
  /** The stage backdrop is only a painting, so its depth is chosen to give a good Einstein ring. */
  mapDepth: 16,
  farDepth: 1e5,
  disc: {
    gain: 8,
    saturation: 2.7,
    dust: 1.1,
    /** Share of the inner radius that full spin removes. */
    spinTightens: 0.3,
    minInner: 1.6,
  },
  /** Below `belowK` the disc puffs up into a thick glowing flow. */
  thick: {
    belowK: 9000,
    fullK: 4500,
    thin: 0.16,
    puffy: 0.22,
    minInner: 2.3,
    gain: 3.4,
    saturation: 1.5,
    dust: 0.9,
  },
  /** Seconds for one turn of the gas at the horizon radius, before Kepler slows it outward. */
  orbitSeconds: 1.1,
  turnoverSeconds: 14,
  /** Sideways shift of the shadow at full spin. */
  spinDrag: 0.55,
  ring: {
    gain: 3,
    color: new Color(1, 0.72, 0.42),
    thickColor: new Color(1, 0.5, 0.17),
    bareColor: new Color(0.55, 0.62, 1),
    bareGain: 1.6,
  },
  swirl: { gain: 0.3, color: new Color(0.42, 0.24, 1) },
  jet: {
    reach: 34,
    wide: 13,
    gain: 2.6,
    core: new Color(0.62, 0.82, 1),
    sheath: new Color(0.36, 0.12, 1),
    segments: 28,
  },
  fieldSeedRange: 50,
  /** Other holes a hole can share the picture with. A binary needs one, a cluster a few. */
  maxOthers: 3,
  /** Skies draw at -1000 to -900 in the opaque queue, bodies and ships at 0. */
  skyDoneOrder: -500,
  /** A hole that is flown past comes after the sky, and before all that floats in front of it. */
  nearOrder: -600,
};

interface Shared {
  users: number;
  quad: PlaneGeometry;
  gas: Texture;
  /** The sky alone, taken before anything else is drawn. */
  sky: FrameCapture;
  /** Everything up to the hole being drawn. */
  now: FrameCapture;
  /** Render call the sky copy belongs to, so that holes sharing a scene share one copy. */
  capturedFrame: number;
  captured: boolean;
  holes: Set<Hole>;
}
interface Hole {
  object: Object3D;
  center: Vector3;
  scale: { value: number };
}
/** One gas texture and one frame copy per renderer, however many holes there are. */
const sharedByContext = new WeakMap<RenderContext, Shared>();

function acquire(ctx: RenderContext): Shared {
  let shared = sharedByContext.get(ctx);
  if (!shared) {
    ctx.registerChunk('blackhole/trace', trace);
    ctx.registerChunk('blackhole/disc', disc);
    const { segments } = TUNING;
    shared = {
      users: 0,
      quad: new PlaneGeometry(2, 2, segments, segments),
      gas: makeGasTexture(),
      sky: new FrameCapture(),
      now: new FrameCapture(),
      capturedFrame: -1,
      captured: false,
      holes: new Set(),
    };
    sharedByContext.set(ctx, shared);
  }
  shared.users++;
  return shared;
}

function release(ctx: RenderContext, shared: Shared): void {
  if (--shared.users > 0) return;
  shared.quad.dispose();
  shared.gas.dispose();
  shared.sky.dispose();
  shared.now.dispose();
  sharedByContext.delete(ctx);
}

/**
 * Draws nothing. It sits in the opaque queue between the sky and the first body, which is the one
 * moment when the frame holds only what should bend. Whichever hole comes first copies for all.
 */
function skyProbe(shared: Shared): Mesh {
  const probe = new Mesh(
    shared.quad,
    new MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false }),
  );
  probe.name = 'sky-probe';
  probe.scale.setScalar(0);
  probe.frustumCulled = false;
  probe.renderOrder = TUNING.skyDoneOrder;
  probe.onBeforeRender = (renderer) => {
    const { frame } = renderer.info.render;
    if (shared.capturedFrame === frame) return;
    shared.capturedFrame = frame;
    shared.captured = shared.sky.grab(renderer);
  };
  return probe;
}

function rootOf(object: Object3D): Object3D {
  let root = object;
  while (root.parent) root = root.parent;
  return root;
}

/** Two strips in one mesh: x = -1..1 across, y = 0..1 along, z = which jet. */
function jetGeometry(): PlaneGeometry {
  const { segments } = TUNING.jet;
  const strip = new PlaneGeometry(2, 1, 2, segments * 2 + 1);
  const position = strip.getAttribute('position');
  const row = 3;
  for (let i = 0; i < position.count; i++) {
    const line = Math.floor(i / row);
    const upper = line <= segments;
    const along = upper ? 1 - line / segments : (line - segments - 1) / segments;
    position.setXYZ(i, position.getX(i), along, upper ? 1 : -1);
  }
  return strip;
}

/** Horizon radius in pixels. */
function pixelsPerHorizon(camera: Camera, center: Vector3, radius: number, height: number): number {
  const ortho = camera as OrthographicCamera;
  if (ortho.isOrthographicCamera)
    return (radius * ortho.zoom * height) / Math.max(ortho.top - ortho.bottom, 1e-9);
  const { fov, zoom, matrixWorld } = camera as PerspectiveCamera;
  const e = matrixWorld.elements;
  const distance = Math.hypot(e[12]! - center.x, e[13]! - center.y, e[14]! - center.z);
  const focal = (0.5 * height * zoom) / Math.tan((fov * Math.PI) / 360);
  return (focal * radius) / Math.max(distance, radius);
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Visible inner edge: spin lets gas orbit closer in. */
export const innerEdge = (inner: number, spin: number, thick = false): number =>
  Math.max(
    thick ? TUNING.thick.minInner : TUNING.disc.minInner,
    inner * (1 - TUNING.disc.spinTightens * spin),
  );

/** Height over radius of the flow, 0 for a thin disc. */
export function puffiness(tempK: number): number {
  const { belowK, fullK, thin, puffy } = TUNING.thick;
  if (tempK >= belowK) return 0;
  return thin + (puffy - thin) * smoothstep(belowK, fullK, tempK);
}

export const createBlackHoleView = (
  body: BodySpec,
  visual: BlackHoleVisual,
  ctx: RenderContext,
  near?: NearHole,
): BlackHoleView => {
  // Transit never sets these up, and without them the gas would be black.
  if (!ctx.shared.uBlackbodyLUT.value) installRelativityLUTs(ctx.shared);
  const shared = acquire(ctx);
  const { disk, horizonRadius } = visual;
  const spin = Math.min(1, Math.max(0, visual.spin));
  const puff = disk ? puffiness(disk.tempK) : 0;
  const look = puff > 0 ? TUNING.thick : TUNING.disc;
  const inner = disk ? innerEdge(disk.inner / horizonRadius, spin, puff > 0) : 3;
  const outer = disk ? Math.max(disk.outer / horizonRadius, inner + 0.5) : 4.5;
  const extent = Math.max(TUNING.extent, outer * TUNING.extentPerDisc);
  const rng = makeRng(derive(visual.seed, 'blackhole'));
  const { ring, swirl, jet } = TUNING;
  const orbitSeconds = near?.orbitSeconds ?? TUNING.orbitSeconds;

  const center = new Vector3();
  const scale = { value: body.radius };
  const toLocal = new Matrix3();
  const toScreen = new Matrix4();
  const gasUniforms: Record<string, IUniform> = {
    ...ctx.shared,
    uCenter: { value: center },
    uScale: scale,
    uSense: { value: body.spin?.sense ?? 1 },
    uInner: { value: inner },
    uOuter: { value: outer },
    uDiscK: { value: disk?.tempK ?? 0 },
    uDiscGain: { value: disk ? look.gain : 0 },
    uSaturation: { value: look.saturation },
    uDust: { value: look.dust },
    uSwirl: { value: swirl.gain * spin },
    uSwirlColor: { value: swirl.color },
    uClock: { value: 0 },
    uTurnover: { value: (TUNING.turnoverSeconds * orbitSeconds) / TUNING.orbitSeconds },
    uOrbitRate: { value: (2 * Math.PI) / orbitSeconds },
    uSeedShift: { value: new Vector2(rng.float(), rng.float()) },
    uFootprint: { value: 0.01 },
    uGas: { value: shared.gas },
    uPuff: { value: puff },
    // FLOW_EDGE heights, for the outer flow which is a quarter taller.
    uFlowRise: { value: Math.sin(Math.atan(2.2 * 1.25 * puff)) },
  };
  const uniforms: Record<string, IUniform> = {
    ...gasUniforms,
    uExtent: { value: extent },
    uToLocal: { value: toLocal },
    uToScreen: { value: toScreen },
    uForward: { value: new Vector3(0, 0, -1) },
    uSpin: { value: TUNING.spinDrag * spin },
    uDetail: { value: 1 },
    uRing: { value: disk ? ring.gain : ring.bareGain },
    uRingColor: { value: puff > 0 ? ring.thickColor : disk ? ring.color : ring.bareColor },
    uSource: { value: 0 },
    uScreen: { value: null },
    uNow: { value: null },
    uKeepNow: { value: false },
    uCube: { value: null },
    uDepth: { value: TUNING.farDepth },
    uOthers: { value: Array.from({ length: TUNING.maxOthers }, () => new Vector4()) },
    uAcross: { value: 1 },
    uSurround: { value: new Vector2() },
    uFieldSeed: { value: rng.range(0, TUNING.fieldSeedRange) },
  };

  let tier: QualityTier = ctx.quality.tier;
  const defines = (): Record<string, number> => ({
    STEPS: near ? TUNING.nearSteps[tier] : TUNING.steps[tier],
    OTHERS: TUNING.maxOthers,
    ...(near && { NEAR: 1 }),
    ...(puff > 0 ? { THICK: 1, SUBSTEPS: TUNING.thickSamples[tier] } : {}),
  });
  const blending = {
    glslVersion: GLSL3,
    transparent: true,
    depthWrite: false,
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
  } as const;
  const material = new ShaderMaterial({
    ...blending,
    blendDst: OneMinusSrcAlphaFactor,
    uniforms,
    defines: defines(),
    vertexShader: ctx.glsl(holeVert),
    fragmentShader: ctx.glsl(holeFrag),
  });
  const hole = new Mesh<BufferGeometry, ShaderMaterial>(near?.cap ?? shared.quad, material);
  if (near) {
    material.side = DoubleSide;
    material.depthWrite = true;
    hole.renderOrder = TUNING.nearOrder;
  }
  hole.frustumCulled = false;

  const object = new Group();
  object.name = 'black-hole';
  const probe = skyProbe(shared);
  object.add(hole);
  if (!near) object.add(probe);

  let jets: Mesh<PlaneGeometry, ShaderMaterial> | null = null;
  const axis = new Vector3(0, 0, 1);
  if (visual.jets) {
    jets = new Mesh(
      jetGeometry(),
      new ShaderMaterial({
        ...blending,
        blendDst: OneFactor,
        uniforms: {
          ...gasUniforms,
          uAxis: { value: axis },
          uReach: { value: jet.reach },
          uWide: { value: jet.wide },
          uFade: { value: 0 },
          uCoreColor: { value: jet.core.clone().multiplyScalar(jet.gain) },
          uSheathColor: { value: jet.sheath.clone().multiplyScalar(jet.gain) },
        },
        vertexShader: ctx.glsl(jetVert),
        fragmentShader: ctx.glsl(jetFrag),
      }),
    );
    jets.frustumCulled = false;
    jets.renderOrder = 1;
    object.add(jets);
  }

  const self: Hole = { object, center, scale };
  shared.holes.add(self);
  const others = uniforms.uOthers!.value as Vector4[];
  const findOthers = (scene: Object3D) => {
    let n = 0;
    for (const other of shared.holes) {
      if (other === self || n === others.length || rootOf(other.object) !== scene) continue;
      const { x, y, z } = other.center;
      others[n++]!.set(x, y, z, other.scale.value);
    }
    while (n < others.length) others[n++]!.w = 0;
  };

  let source: { tex: Texture | null; kind: LensKind } = { tex: null, kind: 'screen' };
  let depth: number | null = null;
  const set = (name: string, value: unknown) => {
    uniforms[name]!.value = value;
  };

  hole.onBeforeRender = (renderer, scene, camera) => {
    // Shadows and other passes may use a different camera than update() saw.
    toScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    findOthers(scene);
    if (near) {
      set('uSource', 1);
      set('uScreen', near.frame());
      set('uCube', near.sky());
      return;
    }
    if (source.tex) {
      set('uKeepNow', false);
      set('uSource', source.kind === 'cube' ? 2 : 1);
      set(source.kind === 'cube' ? 'uCube' : 'uScreen', source.tex);
      return;
    }
    const { capturedFrame, captured, sky, now } = shared;
    const bends =
      source.kind === 'screen' &&
      captured &&
      capturedFrame === renderer.info.render.frame &&
      now.grab(renderer);
    set('uSource', bends ? 1 : 0);
    set('uKeepNow', bends);
    set('uScreen', bends ? sky.texture : null);
    set('uNow', bends ? now.texture : null);
  };

  let disposed = false;
  return {
    object,
    setLensSource(tex, kind) {
      source = { tex, kind };
    },
    setLensDepth(next) {
      depth = next;
    },
    update(frame: BodyViewFrame, radius: number) {
      if (ctx.quality.tier !== tier) {
        tier = ctx.quality.tier;
        material.defines = defines();
        material.needsUpdate = true;
      }
      const { camera } = frame;
      object.updateWorldMatrix(true, false);
      camera.updateWorldMatrix(true, false);
      center.setFromMatrixPosition(object.matrixWorld);
      toLocal.setFromMatrix4(object.matrixWorld).invert();
      // Drop any scale: lengths are handled in horizon radii.
      const e = toLocal.elements;
      const length = Math.hypot(e[0]!, e[1]!, e[2]!) || 1;
      toLocal.multiplyScalar(1 / length);
      axis.set(0, 0, 1).transformDirection(object.matrixWorld);
      scale.value = radius / length;

      camera.getWorldDirection(uniforms.uForward!.value as Vector3);
      const ortho = (camera as OrthographicCamera).isOrthographicCamera === true;
      set(
        'uDepth',
        Math.min(TUNING.farDepth, depth ?? (ortho ? TUNING.mapDepth : TUNING.farDepth)),
      );
      const height = ctx.shared.uResolution.value.y;
      const px = pixelsPerHorizon(camera, center, scale.value, height);
      const { fromPx, toPx } = TUNING.lod;
      set('uFootprint', 1 / Math.max(px, 1e-3));
      set('uDetail', near ? 1 : smoothstep(fromPx, toPx, 2 * SHADOW_RADIUS * px));
      if (near) {
        const e = camera.matrixWorld.elements;
        const far =
          Math.hypot(e[12]! - center.x, e[13]! - center.y, e[14]! - center.z) /
          (extent * scale.value);
        set('uAcross', far > 1 ? Math.asin(1 / far) : Math.PI);
        const { fov } = camera as PerspectiveCamera;
        (uniforms.uSurround!.value as Vector2).set(
          1 - smoothstep(...TUNING.surround, far),
          (2 * Math.tan((fov * Math.PI) / 360)) / height,
        );
      }
      gasUniforms.uClock!.value = frame.time;
      if (jets) {
        jets.visible = frame.modeBlend > 0.01;
        jets.material.uniforms.uFade!.value = frame.modeBlend;
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      shared.holes.delete(self);
      material.dispose();
      (probe.material as Material).dispose();
      if (jets) {
        jets.geometry.dispose();
        (jets.material as Material).dispose();
      }
      release(ctx, shared);
    },
  };
};
