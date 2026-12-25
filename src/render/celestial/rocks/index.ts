import {
  type BufferGeometry,
  Camera,
  type Color,
  DataTexture,
  FloatType,
  Frustum,
  GLSL3,
  Group,
  type IUniform,
  Matrix4,
  NearestFilter,
  type PerspectiveCamera,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  Sphere,
  Vector3,
  Vector4,
  type WebGLRenderTarget,
} from 'three';
import type { RenderContext } from '../../core/types';
import { bakeRocks, bakeStone, type RockPictures } from './bake';
import { Crowd } from './crowd';
import { Field, type FieldSpec, PER_ROCK } from './field';
import rockFrag from './glsl/rock.frag.glsl?raw';
import rockVert from './glsl/rock.vert.glsl?raw';
import rockFace from './glsl/rock-face.glsl?raw';
import rockPlace from './glsl/rock-place.glsl?raw';
import rockShadow from './glsl/rock-shadow.glsl?raw';
import rockShapeGlsl from './glsl/rock-shape.glsl?raw';
import shadeFrag from './glsl/shade.frag.glsl?raw';
import shadeVert from './glsl/shade.vert.glsl?raw';
import { type Fineness, finenessOf, levelsOf, net } from './nets';
import { ShadeBoxes } from './shadows';
import { rockShape } from './shape';

export type { FieldSpec } from './field';

/** A field of stone asteroids to fly through: they tumble, shade themselves and throw shadows on each other. */

const TUNING = {
  /** Large rocks have finer pictures and nets than rubble. Shapes are numbered through, large ones first. */
  sets: [
    { shapes: 3, size: 1024, fine: 256, craters: 230 },
    { shapes: 4, size: 256, fine: 32, craters: 30 },
  ],
  /** A side of a square of a net, in pixels: in the picture and in the shadows. */
  /**
   * The finest net in the shadows. A rock shades itself by its pictures, so only its outline counts there. It is drawn
   * a little smaller there (SHRINK), or the coarse net would stand out of the fine one here and there and spot it.
   */
  shadeFine: 64,
  side: { drawn: { picture: 5, shade: 5 }, light: { picture: 9, shade: 8 } },
  /** Rocks with less than this from middle to edge are left out, px. */
  least: { picture: 0.3, shade: 0.8 },
  row: 512,
  shade: 2048,
  stone: {
    ...{ SOFT: '0.035', LIFT: '1.6', DUSTY: '0.45', BOUNCE: '0.05', GREY: '0.55', SHRINK: '0.025' },
    /** The grain: how steep it is, and how many pieces of it there are along a metre, for each of three sizes. */
    ...{ COARSE: '0.55', MIDDLE: '0.5', FINE: '0.45' },
    PER_METRE: 'vec3(0.115, 0.53, 2.7)',
  },
} as const;

/** How many shapes there are: the large ones and the rubble. */
export const SHAPES = {
  large: [0, TUNING.sets[0].shapes],
  rubble: [TUNING.sets[0].shapes, TUNING.sets[1].shapes],
} as const;

export interface RockLight {
  /** The way to the sun, and its light on a surface that faces it. */
  toSun: Vector3;
  sun: Color;
  /** Its warmth, for the colours at speed. */
  sunK: number;
  toBack: Vector3;
  back: Color;
  skyUp: Color;
  skyDown: Color;
}

export interface RockColors {
  low: Color;
  high: Color;
  dust: Color;
}

export interface RocksSpec {
  field: FieldSpec;
  light: RockLight;
  colors: RockColors;
  /** Called between parts of the work of making it, so that frames can be drawn. */
  rest?: () => Promise<unknown>;
}

interface RockSet {
  first: number;
  shapes: number;
  fine: number;
  pictures: RockPictures;
  nets: BufferGeometry[];
  seen: Crowd;
  shade: { crowd: Crowd; scene: Scene }[];
}

export interface Rocks {
  readonly object: Group;
  /** Puts the rocks in place for a time and an eye. `height` is that of the picture, px. */
  update(camera: PerspectiveCamera, time: number, height: number): void;
  /** Turns the light, for a flight round the sun. The ways may have any length. */
  setSun(toSun: Vector3, toBack: Vector3): void;
  /** Coarser nets and no finest grain, for a machine that needs help. */
  setLight(isLight: boolean): void;
  /** The ship, as a flat round thing that throws a shadow: its middle, its own up, its radius, and its height for that. */
  setShip(at: Vector3, up: Vector3, radius: number, flat: number): void;
  /** Draws the shadows. Call it after `update` and before the frame. */
  prepare(): void;
  /** What a material needs to have the shadows of the field on it, with `#include <rock-shadow>`. */
  readonly shadeUniforms: Record<string, IUniform>;
  /** Places and sizes, 12 numbers for each rock: for whatever has to stay out of them. */
  readonly field: Field;
  stats(): { rocks: number; triangles: number; shadeTriangles: number };
  dispose(): void;
}

/** The sun's view is in the shader, so this one does nothing. */
const STILL = new Camera();
const value = <T>(v: T): IUniform<T> => ({ value: v });

export async function createRocks(ctx: RenderContext, spec: RocksSpec): Promise<Rocks> {
  const { renderer } = ctx;
  ctx.registerChunk('rock-face', rockFace);
  ctx.registerChunk('rock-shape', rockShapeGlsl);
  ctx.registerChunk('rock-place', rockPlace);
  ctx.registerChunk('rock-shadow', rockShadow);
  const { sets, row, stone, least } = TUNING;
  let side: { picture: number; shade: number } = TUNING.side.drawn;
  const uFinest = value(1);
  const object = new Group();
  const field = new Field(spec.field);
  const high = Math.ceil(field.count / row);
  const numbers = new Float32Array(row * 3 * high * 4);
  const places = new DataTexture(numbers, row * 3, high, RGBAFormat, FloatType);
  places.minFilter = places.magFilter = NearestFilter;
  const grain = bakeStone(renderer);
  const { light, colors } = spec;
  const boxes = new ShadeBoxes(TUNING.shade, light.toSun);
  const shadeUniforms: Record<string, IUniform> = {
    uShade0: value(boxes.boxes[0]!.target.depthTexture),
    uShade1: value(boxes.boxes[1]!.target.depthTexture),
    uShade2: value(boxes.boxes[2]!.target.depthTexture),
    uShadeView: value(boxes.boxes.map((b) => b.view)),
    uShadeTexel: value(new Vector3(...boxes.boxes.map((b) => b.texel))),
    uShadeSize: value(TUNING.shade),
    uShip: value(new Vector4(0, 0, 0, 0)),
    uShipUp: value(new Vector4(0, 1, 0, 1)),
  };
  const toBack = light.toBack.clone().normalize();
  const mostOf = (first: number, many: number) => {
    let n = 0;
    for (let i = 0; i < field.count; i++) {
      const s = field.data[i * PER_ROCK + 8]!;
      if (s >= first && s < first + many) n++;
    }
    return Math.max(1, n);
  };

  const made: RockSet[] = [];
  let first = 0;
  for (const { shapes, size: texels, fine, craters } of sets) {
    const forms = Array.from({ length: shapes }, (_, i) =>
      rockShape(`stone-${first + i}`, craters),
    );
    const work = bakeRocks(renderer, ctx.glsl, { shapes: forms, size: texels, fine });
    let step = work.next();
    while (!step.done) {
      await spec.rest?.();
      step = work.next();
    }
    const pictures = step.value;
    const nets = Array.from({ length: levelsOf(fine) }, (_, l) => net(fine >> l));
    const defines = { ROW: row, SHAPES: shapes, ...stone };
    const place = {
      ...{ uCorners: value(pictures.corners), uRocks: value(places), uStep: value(1) },
      ...{ uFine: value(fine), uFirst: value(first) },
      uStretch: value(forms.map((f) => new Vector3(...f.stretch))),
    };
    const most = mostOf(first, shapes);
    const seen = new Crowd(
      nets,
      new ShaderMaterial({
        ...{ glslVersion: GLSL3, defines },
        vertexShader: ctx.glsl(rockVert),
        fragmentShader: ctx.glsl(rockFrag),
        uniforms: {
          ...{ ...ctx.shared, ...place, ...shadeUniforms },
          ...{ uNormals: value(pictures.normals), uTints: value(pictures.tints) },
          ...{ uHighA: value(pictures.highA), uHighB: value(pictures.highB) },
          ...{ uGrain: value(grain.texture), uShare: value(pictures.share), uFinest },
          ...{ uLow: value(colors.low), uHigh: value(colors.high), uDust: value(colors.dust) },
          ...{ uSunWay: value(boxes.toSun), uSun: value(light.sun), uSunK: value(light.sunK) },
          ...{ uBackWay: value(toBack), uBack: value(light.back) },
          ...{ uSkyUp: value(light.skyUp), uSkyDown: value(light.skyDown) },
        },
      }),
      most,
      object,
    );
    const shade = boxes.boxes.map(({ view }) => {
      const scene = new Scene();
      const material = new ShaderMaterial({
        ...{ glslVersion: GLSL3, defines, colorWrite: false },
        vertexShader: ctx.glsl(shadeVert),
        fragmentShader: shadeFrag,
        uniforms: { ...place, uSunView: value(view) },
      });
      return { crowd: new Crowd(nets, material, most, scene), scene };
    });
    made.push({ first, shapes, fine, pictures, nets, seen, shade });
    first += shapes;
  }

  const [eye, nose, ball] = [new Vector3(), new Vector3(), new Sphere()];
  const [cone, clip] = [new Frustum(), new Matrix4()];
  const need: Fineness = { level: 0, on: 0 };

  const shadeNeed = (texels: number, fine: number): Fineness => {
    finenessOf(texels, side.shade, fine, need);
    const finest = Math.max(0, Math.log2(fine / TUNING.shadeFine));
    if (need.level < finest) Object.assign(need, { level: finest, on: 0 });
    return need;
  };

  return {
    ...{ object, field, shadeUniforms },
    update(camera, time, height) {
      camera.updateMatrixWorld();
      eye.setFromMatrixPosition(camera.matrixWorld);
      nose.set(0, 0, -1).transformDirection(camera.matrixWorld);
      clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      cone.setFromProjectionMatrix(clip);
      // At speed the sides of the sky come round to the front, so nothing may be left out.
      const isSlow = ctx.shared.uRelBeta.value === 0;
      field.update(eye.x, eye.y, eye.z, time);
      boxes.follow(eye, nose);
      const { data } = field;
      numbers.set(data);
      places.needsUpdate = true;
      const perRadian = height / (2 * Math.tan((camera.fov * Math.PI) / 360));
      for (const set of made) {
        set.seen.clear();
        for (const [b, { crowd }] of set.shade.entries()) if (boxes.boxes[b]!.isDue) crowd.clear();
      }
      for (let i = 0, o = 0; i < field.count; i++, o += PER_ROCK) {
        const r = data[o + 3]!;
        if (r <= 0) continue;
        const [x, y, z, kind] = [data[o]!, data[o + 1]!, data[o + 2]!, data[o + 8]!];
        const set = made.find((s) => kind < s.first + s.shapes)!;
        ball.center.set(x, y, z);
        // A stretched rock reaches farther than its size.
        ball.radius = r * 1.6;
        const off = Math.max(ball.center.distanceTo(eye) - r, r * 0.1);
        const across = (r * perRadian) / off;
        if (across >= least.picture && (!isSlow || cone.intersectsSphere(ball)))
          set.seen.add(i, finenessOf(across, side.picture, set.fine, need));
        for (const [b, box] of boxes.boxes.entries()) {
          if (!box.isDue) continue;
          const texels = r / box.texel;
          if (texels < least.shade || !boxes.touches(box, x, y, z, ball.radius)) continue;
          set.shade[b]!.crowd.add(i, shadeNeed(texels, set.fine));
        }
      }
      for (const set of made) {
        set.seen.finish();
        for (const [b, { crowd }] of set.shade.entries()) if (boxes.boxes[b]!.isDue) crowd.finish();
      }
    },
    setSun(toSun, away) {
      boxes.turn(toSun);
      toBack.copy(away).normalize();
    },
    setLight(isLight) {
      side = isLight ? TUNING.side.light : TUNING.side.drawn;
      uFinest.value = isLight ? 0 : 1;
    },
    setShip(at, up, radius, flat) {
      (shadeUniforms.uShip!.value as Vector4).set(at.x, at.y, at.z, radius);
      (shadeUniforms.uShipUp!.value as Vector4).set(up.x, up.y, up.z, flat);
    },
    prepare() {
      const before: WebGLRenderTarget | null = renderer.getRenderTarget();
      const { autoClear } = renderer;
      renderer.autoClear = false;
      for (const [b, { target, isDue }] of boxes.boxes.entries()) {
        if (!isDue) continue;
        renderer.setRenderTarget(target);
        renderer.clear();
        for (const { shade } of made) renderer.render(shade[b]!.scene, STILL);
      }
      renderer.setRenderTarget(before);
      renderer.autoClear = autoClear;
    },
    stats: () => ({
      rocks: field.count,
      triangles: made.reduce((n, s) => n + s.seen.triangles, 0),
      shadeTriangles: made.reduce(
        (n, s) => n + s.shade.reduce((m, { crowd }) => m + crowd.triangles, 0),
        0,
      ),
    }),
    dispose() {
      for (const { pictures, nets, seen, shade } of made) {
        pictures.dispose();
        seen.dispose();
        for (const { crowd } of shade) crowd.dispose();
        for (const one of nets) one.dispose();
      }
      boxes.dispose();
      places.dispose();
      grain.dispose();
    },
  };
}
