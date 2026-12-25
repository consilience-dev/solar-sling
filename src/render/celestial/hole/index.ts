import {
  ClampToEdgeWrapping,
  Color,
  type CubeTexture,
  DataTexture,
  DataUtils,
  FloatType,
  GLSL3,
  Group,
  HalfFloatType,
  type IUniform,
  LinearFilter,
  Matrix3,
  Matrix4,
  Mesh,
  NearestFilter,
  NoBlending,
  type PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  RedFormat,
  RGBAFormat,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  type WebGLRenderer,
} from 'three';
import { makeGasTexture } from '../../bodies/blackhole/gasTexture';
import type { LightInfo, RenderContext } from '../../core/types';
import type { CruiseLayer } from '../../cruise/layers';
import { drawnRadius, type Reach } from '../../worlds/distance';
import { SkyBehind } from '../../worlds/sky-behind';
import studyNoise from '../study/noise.glsl?raw';
import type { SkyFrame } from '../types';
import { makeDebris } from './debris';
import gas from './glsl/gas.glsl?raw';
import frag from './glsl/hole.frag.glsl?raw';
import vert from './glsl/hole.vert.glsl?raw';
import jet from './glsl/jet.glsl?raw';
import paths from './glsl/paths.glsl?raw';
import skyGame from './glsl/sky-game.glsl?raw';
import skyStudy from './glsl/sky-study.glsl?raw';
import { eyeRow, makePaths, PATHS, type Paths } from './paths';
import { makeThreads } from './threads';
import { paintVeil } from './veil';

/** A black hole in motion, after pictures 14 and 15 of the look. Lengths are in horizon radii unless noted. */

const TUNING = {
  /** Nearer than this the light round the eye is no longer drawn right. */
  closest: 1.7,
  /** The gas goes once round at its inner edge in so many seconds. */
  lap: 18,
  /** cu/s: 1 cu is 25 km on a map to scale. */
  speedOfLight: 11_992,
  /** And drifts inward by a factor e in so many. */
  drift: 170,
  /** Fineness of the gas (up to 6), and pieces of a ray through the disc. */
  levels: {
    drawn: { OCTAVES: 6, PIECES: 6 },
    light: { OCTAVES: 5, PIECES: 3 },
  },
  threadRows: 256,
  pitch: [2.4, 8, 19, 44, 101, 233],
  /** Where the bending has faded out: this far from the hole across the picture, and at least this wide, rad. */
  reach: { across: 70, least: 0.35, from: 0.6 },
  light: { most: 4, width: 0.8 },
  /** Brightness and strength of colour of the gas. The sky of the flight is much brighter than that of the study. */
  grade: { study: [1, 1], game: [0.42, 1.5] } as const,
  /** The ring at the edge of the dark disc: a share of the colour of the gas, or starlight where there is none. */
  ring: { ofGas: 0.9, starlight: new Color(0.62, 0.74, 1) },
};

export type HoleLevel = keyof typeof TUNING.levels;

export interface HoleLook {
  /** The colour of the gas at its inner edge, in the middle and at its outer edge. */
  inner: Color;
  mid: Color;
  outer: Color;
  /** 0 for none. */
  jets: number;
  jet: Color;
  core: Color;
  /** Inner and outer edge of the bright disc, height over radius, and how far a thin veil goes on. */
  gas: readonly [number, number, number, number];
  veil: number;
}

/** Picture 14, near to the film, and picture 15, in the colours of the game. */
export const HOLE_LOOKS = {
  gold: {
    inner: new Color(1.5, 1.2, 0.82),
    mid: new Color(1.35, 0.68, 0.26),
    outer: new Color(0.75, 0.2, 0.06),
    jets: 0,
    jet: new Color(),
    core: new Color(),
    gas: [2.6, 11.5, 0.011, 27],
    veil: 0.5,
  },
  color: {
    inner: new Color(1.3, 1.3, 1.25),
    mid: new Color(1.45, 0.52, 0.2),
    outer: new Color(0.75, 0.08, 0.42),
    jets: 1,
    jet: new Color(0.2, 0.42, 1.1),
    core: new Color(0.6, 0.85, 1.2),
    gas: [2.6, 11.5, 0.011, 27],
    veil: 0.5,
  },
} as const satisfies Record<string, HoleLook>;

export interface HoleOptions {
  /** Null for a hole that nothing falls into: dark, with only the bent sky round it. */
  look: HoleLook | null;
  position: Vector3;
  /** Of the horizon, in the lengths of the scene. The dark disc in the sky is 2.6 times as large. */
  radius: number;
  /** Unit vector the gas goes round, by the right hand. */
  axis: Vector3;
  /** `study` brings the sky of the pictures. `game` bends the sky of the flight, and wants `prepare` for it. */
  sky: 'study' | 'game';
  /** `drawn` if not given. */
  level?: HoleLevel;
  /** The gas goes once round at its inner edge in so many seconds. */
  lap?: number;
  /** How far off the hole is taken to be, as in `render/worlds/distance.ts`. Truly where it is if not given. */
  reach?: Reach;
  /** Rocks and moons round it, which show how large it is. */
  hasDebris?: boolean;
  /** Pixels along one side of the study's painted sky. */
  skySize?: number;
}

/** Seconds for the gas at the inner edge to go once round. Never less than the true time, or it would outrun light. */
export const lapOf = (radius: number): number =>
  Math.max(
    TUNING.lap,
    (2 * Math.PI * Math.SQRT2 * radius * HOLE_LOOKS.gold.gas[0] ** 1.5) / TUNING.speedOfLight,
  );

const value = <T>(v: T): IUniform<T> => ({ value: v });

let kept: Paths | null = null;
/** They are the same for every hole there is. */
const thePaths = () => {
  kept ??= makePaths();
  return kept;
};

function curvesTexture(renderer: WebGLRenderer): DataTexture {
  const { curves } = thePaths();
  const isFine = renderer.extensions.has('OES_texture_float_linear');
  const data = isFine ? curves : Uint16Array.from(curves, (v) => DataUtils.toHalfFloat(v));
  const type = isFine ? FloatType : HalfFloatType;
  const texture = new DataTexture(data, PATHS.columns, 2 * PATHS.rows, RedFormat, type);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

export function createHole(ctx: RenderContext, options: HoleOptions) {
  const { position, radius, axis, reach: stretch } = options;
  const look = options.look ?? HOLE_LOOKS.gold;
  /** All that moves here is worked out for `TUNING.lap`, and its clock then runs slower or faster. */
  const pace = TUNING.lap / (options.lap ?? TUNING.lap);
  const { renderer } = ctx;
  const chunks: Record<string, string> = {
    ...{ study_noise: studyNoise, hole_paths: paths, hole_gas: gas, hole_jet: jet },
  };
  for (const [name, source] of Object.entries(chunks)) ctx.registerChunk(name, source);
  const sky = options.sky === 'game' ? skyGame : skyStudy;
  const row = new DataTexture(
    new Float32Array(8 * PATHS.rows),
    2 * PATHS.rows,
    1,
    RGBAFormat,
    FloatType,
  );
  row.minFilter = row.magFilter = NearestFilter;
  const curves = curvesTexture(renderer);
  const threads = makeThreads();
  const smoke = makeGasTexture();
  const behind = options.sky === 'game' ? new SkyBehind() : null;
  const veil = behind ? null : paintVeil(ctx, options.skySize);
  const toLocal = new Matrix3();
  const eye = new Vector3();
  const drift = new Float32Array(TUNING.pitch.length);
  const [inner, , , reach] = look.gas;
  /** rad/s of gas at one horizon radius. */
  const rate = (2 * Math.PI * inner ** 1.5) / TUNING.lap;
  const uniforms = {
    ...ctx.shared,
    ...{ uUnproject: value(new Matrix4()), uToClip: value(new Matrix4()), uPixel: value(0.001) },
    ...{ uToLocal: value(toLocal), uEye: value(eye), uFarthest: value(1), uTurn: value(1) },
    uRadius: value(radius),
    ...{ uReach: value(new Vector2()), uFrame: value(new Vector4(0, 0, 1, 1)) },
    ...{
      uCurves: value(curves),
      uEyeRow: value(row),
      uThreads: value(threads),
      uSmoke: value(smoke),
    },
    ...{ uDrift: value(drift), uLaps: value((rate * TUNING.drift) / 1.5), uClock: value(0) },
    ...{ uIn: value(look.inner), uMid: value(look.mid), uOut: value(look.outer) },
    uGrade: value(new Vector2(...TUNING.grade[options.sky])),
    uRing: value(
      options.look
        ? look.inner.clone().multiplyScalar(TUNING.ring.ofGas * TUNING.grade[options.sky][0])
        : TUNING.ring.starlight,
    ),
    ...{ uGas: value(new Vector4(...look.gas)), uVeil: value(look.veil) },
    ...{ uJets: value(look.jets), uJetColor: value(look.jet), uJetCore: value(look.core) },
    uVeilSky: value(veil?.texture ?? null),
    uSkyFrame: value(behind?.texture ?? null),
    uSkyRest: value<CubeTexture | null>(null),
  };
  const defines = (level: HoleLevel) => ({
    ...{ ROWS: PATHS.rows, COLUMNS: PATHS.columns },
    ...TUNING.levels[level],
    ...(behind && { HIDES: 1 }),
    ...(options.look && { GAS: 1 }),
  });
  const material = new ShaderMaterial({
    ...{ name: 'live-hole', glslVersion: GLSL3, transparent: true, depthWrite: behind !== null },
    blending: NoBlending,
    defines: defines(options.level ?? 'drawn'),
    vertexShader: vert,
    fragmentShader: ctx.glsl(frag.replace('#include <hole_sky>', sky)),
    uniforms,
  });
  const sheet = new Mesh(new PlaneGeometry(2, 2), material);
  sheet.frustumCulled = false;
  sheet.renderOrder = -690;
  const object = new Group();
  object.name = 'live-hole';
  object.add(sheet);
  const debris = options.hasDebris
    ? makeDebris(ctx, { position, radius, axis, glow: look.mid, rate })
    : null;
  if (debris) object.add(debris.object);
  const turned = new Quaternion();
  const up = new Vector3(0, 0, 1);
  const turn = new Matrix4();
  const seen = new Vector3();
  let distance = 0;

  return {
    object,
    sheet,
    material,
    uniforms,
    /** After the camera has moved. */
    update({ camera, time: seconds }: SkyFrame): void {
      const time = seconds * pace;
      turned.setFromUnitVectors(up, axis).invert();
      toLocal.setFromMatrix4(turn.makeRotationFromQuaternion(turned));
      eye.setFromMatrixPosition(camera.matrixWorld).sub(position);
      const drawn = stretch ? drawnRadius(eye.length(), radius, stretch) : radius;
      uniforms.uRadius.value = drawn;
      eye.divideScalar(drawn);
      const away = Math.max(TUNING.closest, eye.length());
      eye.setLength(away).applyMatrix3(toLocal);
      if (Math.abs(away - distance) > 1e-5 * away) {
        distance = away;
        eyeRow(
          thePaths(),
          away,
          Math.max(look.gas[1], look.veil > 0 ? reach : 0),
          row.image.data as Float32Array,
        );
        row.needsUpdate = true;
      }
      uniforms.uFarthest.value = away / Math.sqrt(1 - 1 / away);
      uniforms.uClock.value = time;
      debris?.update(time);
      // Rows are counted round and round, so that the numbers stay small however long it runs.
      TUNING.pitch.forEach((pitch, i) => {
        drift[i] = ((pitch * time) / TUNING.drift) % TUNING.threadRows;
      });
      uniforms.uUnproject.value
        .copy(camera.matrixWorld)
        .setPosition(0, 0, 0)
        .multiply(camera.projectionMatrixInverse);
      const height = ctx.shared.uResolution.value.y;
      uniforms.uPixel.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / height;
      uniforms.uToClip.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      const { across, least, from } = TUNING.reach;
      const wide = away < across ? Math.PI : Math.max(least, Math.asin(across / away));
      uniforms.uReach.value.set(wide === Math.PI ? 4 : wide * from, wide === Math.PI ? 5 : wide);
      // The study's sky is drawn here too, so there it is always the whole picture.
      if (behind) fit(camera, wide);
    },
    prepare(layers: readonly CruiseLayer[], camera: PerspectiveCamera): void {
      if (!behind) return;
      behind.take(ctx, layers, camera);
      uniforms.uSkyFrame.value = behind.texture;
      uniforms.uSkyRest.value = behind.rest;
    },
    /** The glow of the gas on a ship. */
    lightOn(ship: Vector3): LightInfo[] {
      if (!options.look) return [];
      const { most, width } = TUNING.light;
      const share = Math.min(
        1,
        (5.2 * radius) / Math.max(ship.distanceTo(position), radius) / width,
      );
      return [{ position, color: look.mid, radius, intensity: most * share * share }];
    },
    setLevel(level: HoleLevel): void {
      material.defines = defines(level);
      material.needsUpdate = true;
    },
    dispose(): void {
      object.removeFromParent();
      sheet.geometry.dispose();
      material.dispose();
      for (const t of [row, curves, threads, smoke]) t.dispose();
      debris?.dispose();
      behind?.dispose();
    },
  };

  /** Only the part of the picture that the hole bends is drawn. From near by that is all of it. */
  function fit(camera: PerspectiveCamera, wide: number): void {
    const frame = uniforms.uFrame.value.set(0, 0, 1, 1);
    seen.copy(position).applyMatrix4(camera.matrixWorldInverse);
    const behindEye = seen.z >= 0;
    const off = Math.atan2(Math.hypot(seen.x, seen.y), Math.abs(seen.z));
    sheet.visible = !(behindEye && Math.PI - off - wide > Math.PI / 2);
    if (behindEye || off + wide > 1.3) return;
    const half = Math.tan((camera.fov * Math.PI) / 360);
    // Never less than the cone covers, wherever in the picture it is.
    const size = Math.tan(off + wide) - Math.tan(off);
    const [x, y] = [seen.x / -seen.z, seen.y / -seen.z];
    const low = new Vector2(x - size, y - size).divide(new Vector2(half * camera.aspect, half));
    const high = new Vector2(x + size, y + size).divide(new Vector2(half * camera.aspect, half));
    low.clampScalar(-1, 1);
    high.clampScalar(-1, 1);
    sheet.visible = high.x > low.x && high.y > low.y;
    frame.set(
      (low.x + high.x) / 2,
      (low.y + high.y) / 2,
      (high.x - low.x) / 2,
      (high.y - low.y) / 2,
    );
  }
}
