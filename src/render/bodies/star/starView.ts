import {
  AddEquation,
  type Camera,
  Color,
  CustomBlending,
  GLSL3,
  Group,
  type IUniform,
  Matrix3,
  Matrix4,
  Mesh,
  OneFactor,
  type OrthographicCamera,
  type PerspectiveCamera,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import type { StarVisual } from '@/contracts';
import type { BodyViewFactory, RenderContext } from '../../core/types';
import glowFrag from './glow.frag.glsl?raw';
import glowVert from './glow.vert.glsl?raw';
import relativityStub from './relativityStub.glsl?raw';
import starCommon from './starCommon.glsl?raw';
import starNoise from './starNoise.glsl?raw';
import surfaceFrag from './surface.frag.glsl?raw';
import surfaceVert from './surface.vert.glsl?raw';
import { starTint } from './tempColor';

type LumClass = StarVisual['lumClass'];

interface ClassLook {
  intensity: number;
  granScale: number;
  granContrast: number;
  lane: number;
  swirl: number;
  /** Boiling speed, rad/s of noise phase. */
  boil: number;
  /** Rotation, rad/s. */
  spin: number;
  spotScale: number;
  /** Multiplies `activity`. */
  spots: number;
  limb: number;
  coronaGain: number;
  streaks: number;
  haloGain: number;
  glint: number;
  /** Star radii. */
  glintReach: number;
  /** Far LOD brightness relative to `intensity`, matched to the textured disc. */
  discLight: number;
  prominences: number;
  wind: number;
}

const DWARF: ClassLook = {
  intensity: 5.2,
  granScale: 17,
  granContrast: 0.6,
  lane: 0.3,
  swirl: 0.5,
  boil: 0.9,
  spin: 0.05,
  spotScale: 3.2,
  spots: 1,
  limb: 0.6,
  coronaGain: 1.5,
  streaks: 0.85,
  haloGain: 0.42,
  glint: 0,
  glintReach: 3.6,
  discLight: 0.62,
  prominences: 1,
  wind: 0,
};

const TUNING = {
  look: {
    dwarf: DWARF,
    giant: {
      ...DWARF,
      discLight: 0.48,
      intensity: 5.4,
      granScale: 3.6,
      granContrast: 0.72,
      lane: 0.38,
      swirl: 0.8,
      boil: 0.28,
      spin: 0.012,
      spotScale: 1.6,
      spots: 0.6,
      limb: 0.75,
      coronaGain: 1.2,
      streaks: 0.6,
      haloGain: 0.4,
      prominences: 0.8,
    },
    supergiant: {
      ...DWARF,
      discLight: 0.58,
      intensity: 5,
      granScale: 2.8,
      granContrast: 0.8,
      lane: 0.45,
      swirl: 1,
      boil: 0.2,
      spin: 0.008,
      spotScale: 1.3,
      spots: 0.6,
      limb: 0.8,
      coronaGain: 1.3,
      streaks: 0.7,
      haloGain: 0.5,
      prominences: 1,
    },
    whiteDwarf: {
      ...DWARF,
      intensity: 11,
      granScale: 7,
      granContrast: 0.12,
      boil: 0.5,
      spin: 0.2,
      spots: 0,
      limb: 0.35,
      coronaGain: 1.6,
      streaks: 0.25,
      haloGain: 0.8,
      glint: 5,
      glintReach: 9,
      prominences: 0,
    },
    brownDwarf: {
      ...DWARF,
      discLight: 0.26,
      intensity: 2.2,
      granScale: 17,
      granContrast: 0.6,
      swirl: 1,
      boil: 0.3,
      spin: 0.09,
      spots: 0,
      limb: 0.7,
      coronaGain: 0.18,
      streaks: 0,
      haloGain: 0.09,
      prominences: 0,
    },
    wolfRayet: {
      ...DWARF,
      intensity: 8,
      granScale: 8,
      granContrast: 0.5,
      boil: 1.6,
      spin: 0.12,
      spots: 0,
      limb: 0.4,
      coronaGain: 1.6,
      streaks: 0.6,
      haloGain: 0.5,
      glint: 2,
      glintReach: 6,
      prominences: 0,
      wind: 1.6,
    },
  } satisfies Record<LumClass, ClassLook>,
  /** Temperatures of dark lanes and hot cells, relative to the star. */
  coolTemp: 0.6,
  /** Hot stars have milder lanes, or the lanes would turn orange on a blue star. */
  coolTempHot: 0.92,
  /** Where stars turn from gold through white to painted blue. */
  blue: { fromK: 6500, toK: 11000 },
  limbHue: { warm: 0.2, blue: 0.75 },
  /** Extra surface light on hot stars, which otherwise read as ice planets. */
  hotLight: 1.8,
  hotTemp: 1.15,
  hotWhite: 0.08,
  /** Hot stars start to glint on their own above this temperature. */
  hotGlint: { fromK: 14000, toK: 28000, strength: 2.2 },
  /** Hot stars have radiative surfaces: weaker cells, no spots. */
  radiative: { fromK: 7500, toK: 14000, contrast: 0.45 },
  flame: new Color(1, 0.05, 0.09),
  flameMix: 0.75,
  /** How far a prominence turns to the star's own colour at its foot. */
  flameFootMix: 0.45,
  /** Pushes hot stars from pale to painted blue. */
  hotFilter: new Color(0.5, 0.74, 1),
  /** Exponent on the halo colour: halos carry the hue, cores go white. */
  haloSaturation: 1.9,
  /** Same idea for the surface, so the filmic curve does not bleach it. */
  surfaceSaturation: { base: 1.7, cool: 1.8 },
  windFlame: new Color(0.55, 0.05, 1),
  windHalo: new Color(0.08, 0.27, 1),
  brown: {
    cool: new Color(0.24, 0.035, 0.12),
    base: new Color(0.62, 0.12, 0.2),
    hot: new Color(1, 0.3, 0.12),
    halo: new Color(0.7, 0.1, 0.25),
  },
  spinLean: 1.05,
  /** Quad half size as a multiple of the corona radius, and its floor in star radii. */
  extent: { perCorona: 2.4, min: 3.4 },
  /** Star diameter in pixels. Two thresholds so a pulsing star does not flicker between them. */
  lod: { enterPx: 24, leavePx: 28 },
  /** Extra glint that fades in as a star shrinks between these diameters. */
  lodGlint: { strength: 0.9, fromPx: 22, toPx: 10 },
  sphereSegments: [96, 64] as const,
  /** Fine enough that relativistic aberration can curve the quad. */
  glowSegments: 24,
  seedRange: 100000,
};

const deepen = (c: Color, k: number) => c.setRGB(c.r ** k, c.g ** k, c.b ** k);

const WHITE = new Color(1, 1, 1);

interface SharedGeometry {
  sphere: SphereGeometry;
  quad: PlaneGeometry;
}
let geometry: SharedGeometry | null = null;
let geometryUsers = 0;

function acquireGeometry(): SharedGeometry {
  geometry ??= {
    sphere: new SphereGeometry(1, ...TUNING.sphereSegments),
    quad: new PlaneGeometry(2, 2, TUNING.glowSegments, TUNING.glowSegments),
  };
  geometryUsers++;
  return geometry;
}

function releaseGeometry(): void {
  if (--geometryUsers > 0) return;
  geometry?.sphere.dispose();
  geometry?.quad.dispose();
  geometry = null;
}

function hasChunk(ctx: RenderContext, name: string): boolean {
  try {
    ctx.glsl(`#include <${name}>`);
    return true;
  } catch {
    return false;
  }
}

function ensureChunks(ctx: RenderContext): void {
  if (hasChunk(ctx, 'star/common')) return;
  const relativity = hasChunk(ctx, 'relativity') ? '#include <relativity>' : relativityStub;
  ctx.registerChunk('star/relativity', relativity);
  ctx.registerChunk('star/noise', starNoise);
  ctx.registerChunk('star/common', starCommon);
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Apparent radius of the disc in pixels and its ratio to the orthographic radius. */
export function projectRadius(
  camera: Camera,
  distance: number,
  radius: number,
  viewportHeight: number,
): { px: number; silhouette: number } {
  const ortho = camera as OrthographicCamera;
  if (ortho.isOrthographicCamera) {
    return {
      px: (radius * ortho.zoom * viewportHeight) / Math.max(ortho.top - ortho.bottom, 1e-9),
      silhouette: 1,
    };
  }
  const { fov, zoom } = camera as PerspectiveCamera;
  // Clamped so a camera brushing the surface keeps finite values.
  const d = Math.max(distance, radius * 1.001);
  const silhouette = d / Math.sqrt(d * d - radius * radius);
  const focal = (0.5 * viewportHeight * zoom) / Math.tan((fov * Math.PI) / 360);
  return { px: (radius * silhouette * focal) / d, silhouette };
}

export const createStarView: BodyViewFactory<StarVisual> = (body, visual, ctx) => {
  ensureChunks(ctx);
  const look: ClassLook = TUNING.look[visual.lumClass];
  const { tempK, activity } = visual;
  const brown = visual.lumClass === 'brownDwarf';
  const wind = visual.lumClass === 'wolfRayet';
  const radiative = brown ? 0 : smoothstep(TUNING.radiative.fromK, TUNING.radiative.toK, tempK);

  const blue = brown ? 0 : smoothstep(TUNING.blue.fromK, TUNING.blue.toK, tempK);
  const coolTemp = TUNING.coolTemp + (TUNING.coolTempHot - TUNING.coolTemp) * blue;
  const boost =
    visual.lumClass === 'giant' || visual.lumClass === 'supergiant' || visual.lumClass === 'dwarf'
      ? TUNING.hotLight * blue
      : 0;
  const intensity = look.intensity * (1 + boost);

  const base = brown ? TUNING.brown.base.clone() : starTint(tempK);
  const cool = brown ? TUNING.brown.cool.clone() : starTint(tempK * coolTemp);
  const hot = brown
    ? TUNING.brown.hot.clone()
    : starTint(tempK * TUNING.hotTemp).lerp(WHITE, TUNING.hotWhite);
  if (!brown) {
    deepen(base, TUNING.surfaceSaturation.base);
    deepen(cool, TUNING.surfaceSaturation.cool);
    const filter = WHITE.clone().lerp(TUNING.hotFilter, blue);
    for (const c of [base, cool]) c.multiply(filter);
  }
  let halo = brown
    ? TUNING.brown.halo.clone()
    : deepen(starTint(tempK).lerp(cool, 0.3), TUNING.haloSaturation);
  let flame = cool.clone().lerp(TUNING.flame, TUNING.flameMix);
  if (wind) {
    halo = TUNING.windHalo.clone();
    flame = TUNING.windFlame.clone();
  }

  const extent = Math.max(visual.coronaScale * TUNING.extent.perCorona, TUNING.extent.min);
  const seed = Math.abs(Math.trunc(visual.seed)) % TUNING.seedRange;
  const hotGlint =
    TUNING.hotGlint.strength * smoothstep(TUNING.hotGlint.fromK, TUNING.hotGlint.toK, tempK);
  const glint = brown ? 0 : Math.max(look.glint, hotGlint);

  const silhouette = { value: 1 };
  const glintNow = { value: glint };
  const centre = new Vector3();
  const worldRadius = { value: body.radius };
  const common: Record<string, IUniform> = {
    ...ctx.shared,
    uTempK: { value: tempK },
    uCool: { value: cool },
    uBase: { value: base },
    uHot: { value: hot },
    uIntensity: { value: intensity },
    uPxRadius: { value: 100 },
    uRadius: { value: body.radius },
    uSeed: { value: seed },
    uSilhouette: silhouette,
    uGlint: glintNow,
    uGlintReach: { value: look.glintReach },
    uGlintTurn: { value: ((seed % 7) - 3) * 0.03 },
    uHalo: { value: halo },
  };
  const spin = new Matrix3();
  const normalToWorld = new Matrix3();
  const phase = { value: 0 };
  const clock = { value: 0 };
  const surface = new ShaderMaterial({
    name: 'star-surface',
    glslVersion: GLSL3,
    defines: brown ? { STAR_BANDS: 1 } : {},
    uniforms: {
      ...common,
      uSpin: { value: spin },
      uNormalToWorld: { value: normalToWorld },
      uPhase: phase,
      uGranScale: { value: look.granScale },
      uGranContrast: {
        value: look.granContrast * (1 - radiative * (1 - TUNING.radiative.contrast)),
      },
      uLane: { value: look.lane },
      uSwirl: { value: look.swirl },
      uSpots: { value: look.spots * activity * (1 - radiative) },
      uSpotScale: { value: look.spotScale },
      uLimb: { value: look.limb },
      uLimbHue: { value: TUNING.limbHue.warm + (TUNING.limbHue.blue - TUNING.limbHue.warm) * blue },
      uCentre: { value: centre },
      uWorldRadius: worldRadius,
    },
    vertexShader: ctx.glsl(surfaceVert),
    fragmentShader: ctx.glsl(surfaceFrag),
  });

  const disc = { value: 0 };
  const glow = new ShaderMaterial({
    name: 'star-glow',
    glslVersion: GLSL3,
    defines: wind ? { STAR_WIND: 1 } : {},
    uniforms: {
      ...common,
      uClock: clock,
      uExtent: { value: Math.max(extent, glint > 0 ? look.glintReach : 0) },
      uCorona: { value: visual.coronaScale },
      uCoronaGain: { value: look.coronaGain },
      uStreaks: { value: look.streaks },
      uHaloGain: { value: look.haloGain },
      uProminence: { value: look.prominences * activity * (1 - blue) },
      uFlame: { value: flame },
      uFlameFoot: { value: flame.clone().lerp(base, TUNING.flameFootMix) },
      uWind: { value: look.wind },
      uDisc: disc,
      uDiscLight: { value: intensity * look.discLight },
    },
    vertexShader: ctx.glsl(glowVert),
    fragmentShader: ctx.glsl(glowFrag),
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
    blendDst: OneFactor,
    transparent: true,
    depthWrite: false,
  });

  const geo = acquireGeometry();
  const sphere = new Mesh(geo.sphere, surface);
  const quad = new Mesh(geo.quad, glow);
  // Aberration moves vertices in the shader, so CPU bounds are meaningless.
  sphere.frustumCulled = false;
  quad.frustumCulled = false;
  const object = new Group();
  object.name = `star-${body.id}`;
  object.add(sphere, quad);

  const lean = new Matrix4().makeRotationX(TUNING.spinLean);
  const turn = new Matrix4();
  const eye = new Vector3();
  let far = false;
  let disposed = false;

  return {
    object,
    update(frame, radius) {
      object.updateWorldMatrix(true, false);
      centre.setFromMatrixPosition(object.matrixWorld);
      eye.setFromMatrixPosition(frame.camera.matrixWorld);
      const view = projectRadius(
        frame.camera,
        centre.distanceTo(eye),
        radius,
        ctx.shared.uResolution.value.y,
      );
      common.uRadius!.value = radius;
      worldRadius.value = radius * object.matrixWorld.getMaxScaleOnAxis();
      common.uPxRadius!.value = view.px;
      silhouette.value = view.silhouette;

      far = view.px * 2 < (far ? TUNING.lod.leavePx : TUNING.lod.enterPx);
      sphere.visible = !far;
      disc.value = far ? 1 : 0;
      if (!brown) {
        const { strength, fromPx, toPx } = TUNING.lodGlint;
        glintNow.value = Math.max(glint, strength * smoothstep(-fromPx, -toPx, -2 * view.px));
      }

      clock.value = frame.time;
      phase.value = frame.time * look.boil;
      turn.makeRotationZ(-((frame.time * look.spin) % (2 * Math.PI))).multiply(lean);
      spin.setFromMatrix4(turn);
      normalToWorld.getNormalMatrix(object.matrixWorld);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      object.removeFromParent();
      surface.dispose();
      glow.dispose();
      releaseGeometry();
    },
  };
};
