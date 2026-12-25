import {
  type Color,
  type CubeTexture,
  GLSL3,
  Matrix3,
  Matrix4,
  Mesh,
  NoBlending,
  type PerspectiveCamera,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import type { LightInfo, RenderContext } from '../../core/types';
import type { CruiseLayer } from '../../cruise/layers';
import { SkyBehind } from '../../worlds/sky-behind';
import type { SkyFrame } from '../types';
import { HOLE_TUNING, type HoleLevel, type HoleLook, lapsOf, runDrift, setEffort } from '.';
import vert from './glsl/hole.vert.glsl?raw';
import pairFrag from './glsl/pair.frag.glsl?raw';
import skyGame from './glsl/sky-game.glsl?raw';
import { curvesTexture, fitFrame, registerChunks, rowsTexture, thePaths, value } from './kit';
import { eyeTable, PATHS } from './paths';
import { makeThreads } from './threads';

/** Two black holes that go round each other, each with its own small disc, inside a wide ring that both feed from. */

const TUNING = {
  /** Lines of the table of eyes, one for each distance. */
  lines: 96,
  /**
   * Gas of each hole in its own horizon radii: inner and outer edge, height over radius, and no veil. The other hole
   * tears away what is farther out than about a third of the distance between them.
   */
  gas: [2.6, 0, 0.012, 0] as const,
  share: 0.55,
  widest: 11.5,
  wideGain: 1.1,
  /** The pattern of the wide ring is so large that it goes round as gravity wants, within these limits. */
  wide: [3, 9] as const,
  /** Where the bending has faded out: so many distances between the two across the picture, and at least so wide, rad. */
  reach: { across: 6, least: 0.3, from: 0.6 },
  order: -600,
};

export interface PairMember {
  /** Its look. Null for a hole that nothing falls into. */
  look: HoleLook | null;
  /** Of the horizon. */
  radius: number;
  mass: number;
  /** Read again in every update. */
  position: Vector3;
  axis: Vector3;
}

export interface PairOptions {
  members: readonly [PairMember, PairMember];
  /** Where they balance. Read again in every update. */
  middle: Vector3;
  /** Unit vector they go round, by the right hand. */
  normal: Vector3;
  apart: number;
  /** Once round. */
  seconds: number;
  level?: HoleLevel;
}

/** Turns the world to axes with z along `axis`, and x as near `toward` as can be. */
function axesOf(axis: Vector3, toward: Vector3, out: Matrix3): Matrix3 {
  const x = toward.clone().addScaledVector(axis, -toward.dot(axis));
  if (x.lengthSq() < 1e-6) x.set(0, 0, 1).addScaledVector(axis, -axis.z);
  x.normalize();
  const y = new Vector3().crossVectors(axis, x);
  return out.set(x.x, x.y, x.z, y.x, y.y, y.z, axis.x, axis.y, axis.z);
}

export function createHolePair(ctx: RenderContext, options: PairOptions) {
  const { members, middle, normal, apart, seconds, level } = options;
  registerChunks(ctx);
  const [inner, , tall] = TUNING.gas;
  const unit = members[0].radius;
  const most = Math.max(members[0].radius, members[1].radius);
  const outer = Math.min(TUNING.widest, (TUNING.share * apart) / most);
  const { closest, grade, ring, lap } = HOLE_TUNING;
  const total = members[0].mass + members[1].mass;
  const [thin, thick] = TUNING.wide;
  const wide = Math.min(thick, Math.max(thin, inner * (seconds / lap) ** (2 / 3)));
  const rows = rowsTexture(eyeTable(thePaths(), closest, TUNING.lines, outer), TUNING.lines);
  const curves = curvesTexture(ctx.renderer);
  const threads = makeThreads();
  const behind = new SkyBehind();
  const drift = new Float32Array(HOLE_TUNING.pitch.length);
  const hasGas = members.some(({ look }) => look);
  const inks = members.flatMap(({ look }): Color[] => {
    const paint = look ?? members.find((m) => m.look)?.look;
    return paint ? [paint.inner, paint.mid, paint.outer] : Array(3).fill(ring.starlight);
  });
  const still = axesOf(normal, new Vector3(1, 0, 0), new Matrix3());
  const uniforms = {
    ...ctx.shared,
    ...{ uUnproject: value(new Matrix4()), uToClip: value(new Matrix4()), uPixel: value(0.001) },
    ...{ uEye: value(new Vector3()), uToMiddle: value(new Vector3()), uRadius: value(unit) },
    ...{ uReach: value(new Vector2()), uFrame: value(new Vector4(0, 0, 1, 1)) },
    uHoles: value(members.map((m) => new Vector4(0, 0, 0, m.radius / unit))),
    uToLocal: value(members.map((m) => axesOf(m.axis, new Vector3(1, 0, 0), new Matrix3()))),
    uInks: value(inks),
    uRing: value(
      members.map(({ look }) =>
        look ? look.inner.clone().multiplyScalar(ring.ofGas * grade.game[0]) : ring.starlight,
      ),
    ),
    ...{ uToOrbit: value(new Matrix3()), uOrbitTurn: value(0), uApart: value(apart / unit) },
    ...{ uBalance: value(members[1].mass / total), uWide: value(wide) },
    uWideGain: value(TUNING.wideGain),
    ...{ uCurves: value(curves), uEyeRow: value(rows), uThreads: value(threads) },
    ...{
      uDrift: value(drift),
      uLaps: value(lapsOf(inner)),
      uEffort: value(new Vector2()),
      uClock: value(0),
      uTurn: value(1),
    },
    ...{ uGas: value(new Vector4(inner, outer, tall, 0)), uVeil: value(0) },
    uGrade: value(new Vector2(...grade.game)),
    ...{ uSkyFrame: value(behind.texture), uSkyRest: value<CubeTexture | null>(null) },
  };
  const material = new ShaderMaterial({
    ...{ name: 'live-hole-pair', glslVersion: GLSL3, uniforms, blending: NoBlending },
    ...{ transparent: true, depthWrite: true, vertexShader: vert },
    fragmentShader: ctx.glsl(pairFrag.replace('#include <hole_sky>', skyGame)),
    defines: {
      ...{ PAIR: 1, ROWS: PATHS.rows, COLUMNS: PATHS.columns, LINES: TUNING.lines },
      ...{ LEAST_DISTANCE: closest, OCTAVES: HOLE_TUNING.pitch.length, ...(hasGas && { GAS: 1 }) },
    },
  });
  const object = new Mesh(new PlaneGeometry(2, 2), material);
  object.name = 'live-hole-pair';
  object.frustumCulled = false;
  object.renderOrder = TUNING.order;
  const way = new Vector3();

  return {
    object,
    material,
    uniforms,
    /** After the camera and the two have moved. */
    update({ camera, time }: SkyFrame): void {
      const u = uniforms;
      u.uEye.value.setFromMatrixPosition(camera.matrixWorld).sub(middle).divideScalar(unit);
      const away = u.uEye.value.length() * unit;
      u.uToMiddle.value.copy(u.uEye.value).normalize().negate();
      members.forEach(({ position, radius }, i) => {
        way.copy(position).sub(middle).divideScalar(unit);
        u.uHoles.value[i]!.set(way.x, way.y, way.z, radius / unit);
      });
      way.copy(members[1].position).sub(members[0].position).normalize();
      axesOf(normal, way, u.uToOrbit.value);
      way.applyMatrix3(still);
      u.uOrbitTurn.value = Math.atan2(way.y, way.x) / (2 * Math.PI);
      runDrift(time, drift);
      setEffort(u.uEffort.value, ctx, level);
      u.uClock.value = time;
      u.uUnproject.value
        .copy(camera.matrixWorld)
        .setPosition(0, 0, 0)
        .multiply(camera.projectionMatrixInverse);
      const height = ctx.shared.uResolution.value.y;
      u.uPixel.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / height;
      u.uToClip.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      const { across, least, from } = TUNING.reach;
      const far = across * apart;
      const wideAngle = away < far ? Math.PI : Math.max(least, Math.asin(far / away));
      if (wideAngle === Math.PI) u.uReach.value.set(4, 5);
      else u.uReach.value.set(wideAngle * from, wideAngle);
      object.visible = fitFrame(camera, middle, wideAngle, u.uFrame.value);
    },
    prepare(layers: readonly CruiseLayer[], camera: PerspectiveCamera): void {
      behind.take(ctx, layers, camera);
      uniforms.uSkyFrame.value = behind.texture;
      uniforms.uSkyRest.value = behind.rest;
    },
    /** The glow of the gas of each on a ship. */
    lightOn(ship: Vector3): LightInfo[] {
      const { most: brightest, width } = HOLE_TUNING.light;
      return members.flatMap(({ look, position, radius }) => {
        if (!look) return [];
        const share = Math.min(
          1,
          (5.2 * radius) / Math.max(ship.distanceTo(position), radius) / width,
        );
        return [{ position, color: look.mid, radius, intensity: brightest * share * share }];
      });
    },
    dispose(): void {
      object.removeFromParent();
      object.geometry.dispose();
      material.dispose();
      for (const t of [rows, curves, threads]) t.dispose();
      behind.dispose();
    },
  };
}
