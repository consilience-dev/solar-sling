import {
  AddEquation,
  type Camera,
  Color,
  CustomBlending,
  DoubleSide,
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
  Vector3,
} from 'three';
import type { BodySpec, NeutronStarVisual } from '@/contracts';
import { derive, makeRng } from '@/core/prng';
import type { BodyView, RenderContext } from '../../core/types';
import { BLACKBODY_LUT, blackbodyLinearRGB } from '../../luts/blackbody';
import { type Burst, burstAt } from './burst';
import { createBeamGeometry, createFieldGeometry } from './geometry';
import beamsFrag from './glsl/beams.frag.glsl?raw';
import beamsVert from './glsl/beams.vert.glsl?raw';
import common from './glsl/common.glsl?raw';
import fieldFrag from './glsl/field.frag.glsl?raw';
import fieldVert from './glsl/field.vert.glsl?raw';
import glowFrag from './glsl/glow.frag.glsl?raw';
import glowVert from './glsl/glow.vert.glsl?raw';

const TUNING = {
  tempK: 600_000,
  /** The star is never drawn smaller than this. */
  minDiameterPx: 6,
  /** All HDR. The core must stay above 8. */
  core: 14,
  halo: 1.5,
  wide: 0.32,
  /** End of the wide glow in star radii: the usual spin zone. */
  wideReach: 10,
  glint: 5,
  glintReach: 6.5,
  hotCaps: 0.9,
  /** Half size of the glow quad in star radii. */
  extent: 12,
  /** Fine enough that relativistic aberration can curve the quad. */
  glowSegments: 24,
  fieldLight: 0.62,
  fieldWidth: 0.13,
  fieldMinPx: 1.5,
  /** Radians per star radius: the lines trail a little. */
  twist: 0.035,
  tint: new Color(0.2, 0.13, 1),
  /** Exponent on the star's colour: the tone curve bleaches bright light, so start more saturated. */
  saturation: 1.7,
  magnetar: {
    tint: new Color(0.5, 0.05, 1),
    /** Mixes the star's blue toward violet-white. */
    blue: new Color(0.55, 0.26, 1),
    halo: 2.1,
    wide: 0.3,
    fieldLight: 0.7,
    arc: 3.2,
    arcColor: new Color(0.6, 0.16, 1),
  },
  /**
   * Multipliers in flight. There a rogue star is 30 to 42 cu across the radius instead of 2 su, with
   * pickups and the flyby ring only about 2 radii from its centre, so its light has to stay close.
   */
  flight: {
    halo: 0.6,
    falloff: 2.6,
    wide: 0.4,
    wideReach: 0.4,
    glint: 0.55,
    glintReach: 0.42,
    field: 0.6,
    spread: 0.17,
    fieldWidth: 0.55,
  },
  arcWidth: 0.2,
  /** New arcs per second in each slot, and shape changes per second. */
  arcRate: { normal: 1.7, reduced: 0.4 },
  crackle: { normal: 16, reduced: 3 },
  beam: {
    /** Drawn cone as a multiple of the half-angle, so the soft edge is not cut. */
    proxy: 1.9,
    maxTan: 3,
    stub: 5,
    stubReach: 4,
    long: 0.6,
    longReach: 48,
    knotSpeed: 1.6,
    glare: 2.2,
    /** The camera counts as inside a beam a little early, before the near plane cuts it. */
    insideMargin: 1.15,
  },
  /**
   * Angle between spin axis and magnetic axis. The slingshot view is nearly side-on to the field, so
   * the stubs lie along the hazard beams. In flight the beams sweep out cones like a lighthouse.
   */
  tilt: { transit: 1.45, cruise: 1.05 },
  /** In flight the spin axis leans from the line of sight to mostly up. */
  lean: { angle: 1.2, roll: 0.55 },
  spinRate: [0.5, 1.1] as const,
  /** Noise loses precision at large times, so shader time wraps here, s. */
  clockWrap: 600,
};

/** `setSpin` locks the look to a gameplay phase, for example a beam hazard. */
export interface NeutronStarView extends BodyView {
  /**
   * Points the first beam at `angle` radians from the object's +x axis, turning about its +z axis.
   * It takes effect at once. After the first call the star no longer turns by itself.
   */
  setSpin(angle: number): void;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Pixels per world unit at `distance` from the camera. */
export function pixelsPerUnit(camera: Camera, distance: number, viewportHeight: number): number {
  const ortho = camera as OrthographicCamera;
  if (ortho.isOrthographicCamera) return (viewportHeight * ortho.zoom) / (ortho.top - ortho.bottom);
  const { fov, zoom } = camera as PerspectiveCamera;
  return (
    (0.5 * viewportHeight * zoom) / (Math.tan((fov * Math.PI) / 360) * Math.max(distance, 1e-3))
  );
}

/** Rotation from the magnetic frame (+z = first beam) to the object's axes. */
export function magneticFrame(
  spin: number,
  roll: number,
  modeBlend: number,
  out: Matrix4,
): Matrix4 {
  const { tilt, lean } = TUNING;
  out.makeRotationZ(roll * modeBlend);
  out.multiply(scratch.makeRotationX(-lean.angle * modeBlend));
  out.multiply(scratch.makeRotationZ(spin));
  return out.multiply(scratch.makeRotationY(lerp(tilt.transit, tilt.cruise, modeBlend)));
}
const scratch = new Matrix4();

export function createNeutronStarView(
  body: BodySpec,
  visual: NeutronStarVisual,
  ctx: RenderContext,
): NeutronStarView {
  ctx.registerChunk('neutronstar/common', common);
  const { magnetar, beams, beamHalfAngle } = visual;
  const rng = makeRng(derive(visual.seed, 'neutron-star'));
  const rate = rng.range(...TUNING.spinRate) * (rng.chance(0.5) ? 1 : -1);
  const phase = rng.range(0, 2 * Math.PI);
  const roll = rng.range(-1, 1) * TUNING.lean.roll;
  const look = magnetar ? TUNING.magnetar : TUNING;

  const blue = new Color(...blackbodyLinearRGB(Math.min(TUNING.tempK, BLACKBODY_LUT.maxK)));
  blue.setRGB(...(blue.toArray().map((c) => c ** TUNING.saturation) as [number, number, number]));
  if (magnetar) blue.lerp(TUNING.magnetar.blue, 0.6);

  const mag = new Matrix3();
  const radiusNow = { value: body.radius };
  const clock = { value: 0 };
  const burst = { value: new Vector3(0, 1, 0) };
  const uniforms: Record<string, IUniform> = {
    ...ctx.shared,
    uMag: { value: mag },
    uRadius: radiusNow,
    uTempK: { value: TUNING.tempK },
    uClock: clock,
    uSeed: { value: rng.range(0, 100) },
    uBlue: { value: blue },
    uTint: { value: look.tint },
    uBurst: burst,
  };
  const material = (
    name: string,
    vertexShader: string,
    fragmentShader: string,
    own: Record<string, IUniform>,
  ) =>
    new ShaderMaterial({
      name: `neutronstar-${name}`,
      glslVersion: GLSL3,
      uniforms: { ...uniforms, ...own },
      vertexShader: ctx.glsl(vertexShader),
      fragmentShader: ctx.glsl(fragmentShader),
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: OneFactor,
      blendDst: OneFactor,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    });

  const pxRadius = { value: 10 };
  const halo = { value: 0 };
  const falloff = { value: 1 };
  const wide = { value: 0 };
  const wideReach = { value: 0 };
  const glint = { value: 0 };
  const glintReach = { value: 0 };
  const field = { value: 0 };
  const spread = { value: 1 };
  const fieldWidth = { value: 0 };
  /** Moves the light between the slingshot view and the compact look for flight. */
  const applyBlend = () => {
    const { flight } = TUNING;
    halo.value = look.halo * lerp(1, flight.halo, blend);
    falloff.value = lerp(1, flight.falloff, blend);
    wide.value = look.wide * lerp(1, flight.wide, blend);
    wideReach.value = TUNING.wideReach * lerp(1, flight.wideReach, blend);
    glint.value = TUNING.glint * lerp(1, flight.glint, blend);
    glintReach.value = TUNING.glintReach * lerp(1, flight.glintReach, blend);
    field.value = look.fieldLight * lerp(1, flight.field, blend);
    spread.value = lerp(1, flight.spread, blend);
    fieldWidth.value = TUNING.fieldWidth * lerp(1, flight.fieldWidth, blend);
  };
  const object = new Group();
  object.name = `neutronstar-${body.id}`;
  const meshes: Array<Mesh<PlaneGeometry | ReturnType<typeof createBeamGeometry>, ShaderMaterial>> =
    [];
  const add = (geometry: (typeof meshes)[number]['geometry'], mat: ShaderMaterial) => {
    const mesh = new Mesh(geometry, mat);
    // Shaders move the vertices, so CPU bounds are meaningless.
    mesh.frustumCulled = false;
    meshes.push(mesh);
    object.add(mesh);
  };

  add(
    new PlaneGeometry(2, 2, TUNING.glowSegments, TUNING.glowSegments),
    material('glow', glowVert, glowFrag, {
      uExtent: { value: TUNING.extent },
      uPxRadius: pxRadius,
      uCore: { value: TUNING.core },
      uHalo: halo,
      uFalloff: falloff,
      uWide: wide,
      uWideReach: wideReach,
      uGlint: glint,
      uGlintReach: glintReach,
      uGlintTurn: { value: rng.range(-0.12, 0.12) },
      uHotCaps: { value: TUNING.hotCaps },
    }),
  );
  const arcRate = { value: TUNING.arcRate.normal };
  const crackle = { value: TUNING.crackle.normal };
  add(
    createFieldGeometry(visual.seed, magnetar),
    material('field', fieldVert, fieldFrag, {
      uTwist: { value: TUNING.twist },
      uSpread: spread,
      uWidth: fieldWidth,
      uMinPx: { value: TUNING.fieldMinPx },
      uArcWidth: { value: TUNING.arcWidth },
      uPxRadius: pxRadius,
      uArcRate: arcRate,
      uCrackle: crackle,
      uField: field,
      uArc: { value: TUNING.magnetar.arc },
      uArcColor: { value: TUNING.magnetar.arcColor },
    }),
  );
  const { proxy, maxTan, stubReach, longReach } = TUNING.beam;
  const proxyTan = Math.min(Math.tan(Math.min(beamHalfAngle * proxy, 1.4)), maxTan);
  const reach = { value: stubReach };
  const long = { value: 0 };
  const inside = { value: false };
  if (beams) {
    add(
      createBeamGeometry(),
      material('beams', beamsVert, beamsFrag, {
        uReach: reach,
        uProxyTan: { value: proxyTan },
        uBeamTan: { value: Math.tan(beamHalfAngle) },
        uStub: { value: TUNING.beam.stub },
        uStubReach: { value: stubReach },
        uLong: long,
        uLongReach: { value: longReach },
        uKnotSpeed: { value: TUNING.beam.knotSpeed },
        uGlare: { value: TUNING.beam.glare },
        uInside: inside,
      }),
    );
  }

  const frameMatrix = new Matrix4();
  const centre = new Vector3();
  const eye = new Vector3();
  const flare: Burst = { flash: 0, ring: 1, ringGain: 0 };
  let locked = false;
  let spin = phase;
  let blend = 0;
  let disposed = false;
  const orient = () => {
    mag.setFromMatrix4(magneticFrame(spin, roll, blend, frameMatrix));
  };
  orient();

  /** True when the camera sits in either cone, whose near faces it then cannot see. */
  const cameraInBeam = (perspective: boolean): boolean => {
    if (!perspective) return false;
    object.worldToLocal(eye);
    const m = mag.elements;
    const z = Math.abs(eye.x * m[6]! + eye.y * m[7]! + eye.z * m[8]!);
    const across = Math.sqrt(Math.max(eye.lengthSq() - z * z, 0));
    const margin = TUNING.beam.insideMargin;
    return (
      z < reach.value * radiusNow.value * margin &&
      across < (z * proxyTan + radiusNow.value) * margin
    );
  };

  return {
    object,
    setSpin(angle) {
      locked = true;
      spin = angle;
      orient();
    },
    update(frame, radius) {
      object.updateWorldMatrix(true, false);
      centre.setFromMatrixPosition(object.matrixWorld);
      eye.setFromMatrixPosition(frame.camera.matrixWorld);
      const worldRadius = radius * object.matrixWorld.getMaxScaleOnAxis();
      const px =
        worldRadius *
        pixelsPerUnit(frame.camera, centre.distanceTo(eye), ctx.shared.uResolution.value.y);
      const grow = Math.max(1, TUNING.minDiameterPx / 2 / Math.max(px, 1e-6));
      radiusNow.value = radius * grow;
      pxRadius.value = px * grow;

      clock.value = frame.time % TUNING.clockWrap;
      blend = Math.min(1, Math.max(0, frame.modeBlend));
      applyBlend();
      if (!locked) spin = (phase + rate * frame.time) % (2 * Math.PI);
      orient();

      long.value = TUNING.beam.long * blend;
      // Only as long as it is visible, so the slingshot view shades few pixels.
      reach.value = blend > 0 ? longReach : stubReach;
      inside.value = beams && cameraInBeam((frame.camera as PerspectiveCamera).isPerspectiveCamera);

      if (magnetar) {
        const reduced = ctx.quality.reducedFlashing;
        burstAt(visual.seed, frame.time, reduced, flare);
        burst.value.set(flare.flash, flare.ring, flare.ringGain);
        arcRate.value = reduced ? TUNING.arcRate.reduced : TUNING.arcRate.normal;
        crackle.value = reduced ? TUNING.crackle.reduced : TUNING.crackle.normal;
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      object.removeFromParent();
      for (const mesh of meshes) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    },
  };
}
