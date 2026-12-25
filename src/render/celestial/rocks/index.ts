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
  Quaternion,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  Sphere,
  Vector3,
  Vector4,
  type WebGLRenderTarget,
} from 'three';
import type { RenderContext } from '../../core/types';
import { Crowd } from './crowd';
import { Field, type FieldSpec, PER_ROCK, type Rows } from './field';
import rockFrag from './glsl/rock.frag.glsl?raw';
import rockVert from './glsl/rock.vert.glsl?raw';
import rockFace from './glsl/rock-face.glsl?raw';
import rockPlace from './glsl/rock-place.glsl?raw';
import rockShadow from './glsl/rock-shadow.glsl?raw';
import rockShapeGlsl from './glsl/rock-shape.glsl?raw';
import shadeFrag from './glsl/shade.frag.glsl?raw';
import shadeVert from './glsl/shade.vert.glsl?raw';
import { Ground, PATCH } from './ground';
import { type Fineness, finenessOf, net } from './nets';
import { ShadeBoxes, type ShadeSpec } from './shadows';
import { type RockShape, rockShape } from './shape';
import { RockStock, type SetSpec, type StockSet } from './stock';

export { type FieldSpec, PER_ROCK, type Rows } from './field';
export type { ShadeSpec } from './shadows';
export type { SetSpec } from './stock';

/** A field of stone asteroids to fly through: they tumble, shade themselves and throw shadows on each other. */

const TUNING = {
  /** Large rocks have finer pictures and nets than rubble. Shapes are numbered through, large ones first. */
  sets: [
    { shapes: 3, size: 1024, fine: 256, craters: 230, kind: 'whole' },
    { shapes: 4, size: 256, fine: 32, craters: 30, kind: 'whole' },
  ],
  /** The one rock that is so large that it is ground, if a field has it: its net is cut into squares. */
  ground: { shapes: 1, size: 1024, fine: 1024, craters: 1600, kind: 'ground' },
  /** A side of a square of its finest net, px. */
  groundSide: { drawn: 11, light: 18 },
  /** The same in its shadow, which has all of the ground, seen or not. */
  groundShade: 26,
  /** A side of a square of a net, in pixels: in the picture and in the shadows. */
  /**
   * The finest net in the shadows. A rock shades itself by its pictures, so only its outline counts there. It is drawn
   * a little smaller there (SHRINK), or the coarse net would stand out of the fine one here and there and spot it.
   */
  shadeFine: { drawn: [64, 64, 64], plain: [16, 8, 8] },
  /** The coarsest net in the picture, and in the shadows. Every net in use costs a draw. */
  coarsest: { drawn: { picture: 4, shade: 4 }, plain: { picture: 8, shade: 8 } },
  side: {
    drawn: { picture: 5, shade: 5 },
    /** Enough for rocks that are whole and round: only their outlines show the net. */
    plain: { picture: 15, shade: 14 },
    light: { picture: 20, shade: 18 },
  },
  /** Rocks with less than this from middle to edge are left out, px. */
  least: { picture: 0.3, shade: 0.8 },
  row: 512,
  shade: { size: 2048, half: [42, 230, 1500], every: [1, 2, 4] },
  stone: {
    ...{
      SOFT: '0.035',
      LIFT: '1.6',
      DUSTY: '0.45',
      BOUNCE: '0.05',
      GREY: '0.25',
      SHRINK: '0.025',
      SHRINK_GROUND: '0.004',
    },
    /** The grain: how steep it is, and how many pieces of it there are along a metre, for each of three sizes. */
    ...{ COARSE: '0.55', COARSE_GROUND: '0.36', MIDDLE: '0.5', FINE: '0.45' },
    PER_METRE: 'vec3(0.115, 0.53, 2.7)',
  },
} as const;

/** How many shapes there are: the large ones and the rubble. */
export const SHAPES = {
  large: [0, TUNING.sets[0].shapes],
  rubble: [TUNING.sets[0].shapes, TUNING.sets[1].shapes],
} as const;

/** The shape of the rock that is ground. */
export const GROUND = TUNING.sets.reduce((n, { shapes }) => n + shapes, 0);
export const groundShape = (): RockShape =>
  rockShape(`stone-${GROUND}`, TUNING.ground.craters, 'ground');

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
  /** What the field is like, or rocks that stand where somebody else puts them. */
  field: FieldSpec | Rows;
  /** Other rocks than the usual ones. The field counts their shapes through. */
  sets?: readonly SetSpec[];
  /** Coarser nets, for a game that has much else to draw. */
  isPlain?: boolean;
  /** Other shadow boxes than the usual ones. */
  shade?: ShadeSpec;
  /** Rings of light shine on the rocks near them, so far, m. See `setRings`. */
  ringReach?: number;
  /** The first placed rock has the shape GROUND, and the eye comes close to it. */
  hasGround?: boolean;
  light: RockLight;
  colors: RockColors;
  /** Called between parts of the work of making it, so that frames can be drawn. */
  rest?: () => Promise<unknown>;
}

/** A ring of light: its middle, the way through it, and how wide it is. */
export interface RingLight {
  middle: Vector3;
  normal: Vector3;
  radius: number;
  color: Color;
  gain: number;
}

interface Drawn {
  set: StockSet;
  /** One square, for the rock that is ground. */
  square: BufferGeometry | null;
  seen: Crowd | null;
  ground: Ground | null;
  shade: { crowd: Crowd | null; ground: Ground | null; scene: Scene }[];
}

export interface Rocks {
  readonly object: Group;
  /**
   * Puts the rocks in place for a time and an eye. `height` is that of the picture, px. With `isAll`, those out of the
   * picture are drawn too, for another camera.
   */
  update(camera: PerspectiveCamera, time: number, height: number, isAll?: boolean): void;
  /**
   * Turns the light, for a flight round the sun. The ways may have any length. With `at`, the sun is that near, and
   * shines on each rock from there.
   */
  setSun(toSun: Vector3, toBack: Vector3, at?: Vector3 | null): void;
  /** The rings that shine on the rocks, for a field with `ringReach`. Two at most. */
  setRings(rings: readonly RingLight[]): void;
  /** Coarser nets and no finest grain, for a machine that needs help. */
  setLight(isLight: boolean): void;
  /** The ship, as a flat round thing that throws a shadow: its middle, its own up, its radius, and its height for that. */
  setShip(at: Vector3, up: Vector3, radius: number, flat: number): void;
  /** Draws the shadows. Call it after `update` and before the frame. */
  prepare(): void;
  /** What a material needs to have the shadows of the field on it, with `#include <rock-shadow>`. */
  readonly shadeUniforms: Record<string, IUniform>;
  /** Places and sizes, 12 numbers for each rock: for whatever has to stay out of them. */
  readonly field: Rows;
  stats(): { rocks: number; triangles: number; shadeTriangles: number };
  /** The graphics card has lost its pictures: they are painted again. */
  contextRestored(): void;
  dispose(): void;
}

/** The sun's view is in the shader, so this one does nothing. */
const STILL = new Camera();
const value = <T>(v: T): IUniform<T> => ({ value: v });
const RINGS = 2;

export async function createRocks(ctx: RenderContext, spec: RocksSpec): Promise<Rocks> {
  const { renderer } = ctx;
  const { ground: groundSet, row, stone, least } = TUNING;
  ctx.registerChunk('rock-face', rockFace);
  ctx.registerChunk('rock-shape', rockShapeGlsl);
  ctx.registerChunk('rock-place', rockPlace);
  ctx.registerChunk('rock-shadow', rockShadow);
  const stock = await RockStock.of(
    ctx,
    [...(spec.sets ?? TUNING.sets), ...(spec.hasGround ? [groundSet] : [])],
    spec.rest,
  );
  const fullSide = spec.isPlain ? TUNING.side.plain : TUNING.side.drawn;
  const shadeFine = spec.isPlain ? TUNING.shadeFine.plain : TUNING.shadeFine.drawn;
  const coarsest = spec.isPlain ? TUNING.coarsest.plain : TUNING.coarsest.drawn;
  let side: { picture: number; shade: number } = fullSide;
  const uFinest = value(1);
  const object = new Group();
  const field = 'kinds' in spec.field ? new Field(spec.field) : spec.field;
  const high = Math.ceil(field.count / row);
  const numbers = new Float32Array(row * 3 * high * 4);
  const places = new DataTexture(numbers, row * 3, high, RGBAFormat, FloatType);
  places.minFilter = places.magFilter = NearestFilter;
  const { light, colors } = spec;
  const shadeSpec = spec.shade ?? TUNING.shade;
  const boxes = new ShadeBoxes(shadeSpec, light.toSun);
  const shadeUniforms: Record<string, IUniform> = {
    ...Object.fromEntries(boxes.boxes.map((b, i) => [`uShade${i}`, value(b.target.depthTexture)])),
    uShadeView: value(boxes.boxes.map((b) => b.view)),
    uShadeTexel: value(boxes.boxes.map((b) => b.texel)),
    uShadeSize: value(shadeSpec.size),
    uShip: value(new Vector4(0, 0, 0, 0)),
    uShipUp: value(new Vector4(0, 1, 0, 1)),
  };
  const toBack = light.toBack.clone().normalize();
  /** Where the sun is. With a last number of 0, as at first, it is far off, and only its way counts. */
  const uSunAt = value(new Vector4(0, 0, 0, 0));
  const rings = {
    uRing: value(Array.from({ length: RINGS }, () => new Vector4())),
    uRingAxis: value(Array.from({ length: RINGS }, () => new Vector3())),
    uRingLight: value(Array.from({ length: RINGS }, () => new Vector3())),
  };
  const mostOf = (first: number, many: number) => {
    let n = 0;
    for (let i = 0; i < field.count; i++) {
      const s = field.data[i * PER_ROCK + 8]!;
      if (s >= first && s < first + many) n++;
    }
    return Math.max(1, n);
  };

  const eye = new Vector3();
  const made = stock.sets.map((set): Drawn => {
    const { first, forms, nets, uniforms } = set;
    const { fine, shapes, kind } = set.spec;
    const isGround = kind === 'ground';
    const square = isGround ? net(PATCH, 1) : null;
    const defines = {
      ...{ ROW: row, SHAPES: shapes, SHADES: boxes.boxes.length, ...stone },
      ...(spec.ringReach && { RINGS, RING_REACH: spec.ringReach.toFixed(1) }),
      ...(isGround && { GROUND: '', SHRINK: stone.SHRINK_GROUND, COARSE: stone.COARSE_GROUND }),
    };
    const place = {
      ...{ uCorners: uniforms.uCorners, uRocks: value(places), uStep: value(1) },
      ...{ uFine: value(fine), uFirst: value(first) },
      uStretch: value(forms.map((f) => new Vector3(...f.stretch))),
    };
    const most = mostOf(first, shapes);
    const stoneMaterial = new ShaderMaterial({
      ...{ glslVersion: GLSL3, defines },
      vertexShader: ctx.glsl(rockVert),
      fragmentShader: ctx.glsl(rockFrag),
      uniforms: {
        ...{ ...ctx.shared, ...place, ...shadeUniforms },
        ...{ ...uniforms, ...rings, uFinest, uSunAt },
        ...{ uLow: value(colors.low), uHigh: value(colors.high), uDust: value(colors.dust) },
        ...{ uSunWay: value(boxes.toSun), uSun: value(light.sun), uSunK: value(light.sunK) },
        ...{ uBackWay: value(toBack), uBack: value(light.back) },
        ...{ uSkyUp: value(light.skyUp), uSkyDown: value(light.skyDown), uReach: value(1) },
        uEye: value(eye),
      },
    });
    const seen = isGround ? null : new Crowd(nets, stoneMaterial, most, object);
    const ground = square && new Ground(square, stoneMaterial, forms[0]!, fine, object);
    const shade = boxes.boxes.map(({ view }) => {
      const scene = new Scene();
      const material = new ShaderMaterial({
        ...{ glslVersion: GLSL3, defines, colorWrite: false },
        vertexShader: ctx.glsl(shadeVert),
        fragmentShader: shadeFrag,
        uniforms: { ...place, uSunView: value(view), uReach: value(1), uEye: value(eye) },
      });
      return {
        crowd: isGround ? null : new Crowd(nets, material, most, scene),
        ground: square && new Ground(square, material, forms[0]!, fine, scene),
        scene,
      };
    });
    return { set, square, seen, ground, shade };
  });

  const [nose, ball] = [new Vector3(), new Sphere()];
  const [cone, clip] = [new Frustum(), new Matrix4()];
  const place = { at: new Vector3(), size: 1, turn: new Quaternion() };
  let isLighter = false;
  const inPicture = (b: Sphere) => cone.intersectsSphere(b);
  const need: Fineness = { level: 0, on: 0 };

  const shadeNeed = (texels: number, fine: number, box: number): Fineness => {
    finenessOf(texels, side.shade, fine, need);
    const finest = Math.max(0, Math.log2(fine / shadeFine[box]!));
    if (need.level < finest) Object.assign(need, { level: finest, on: 0 });
    return notCoarser(fine, coarsest.shade);
  };
  /** Keeps `need` from going past a net of so many parts. */
  const notCoarser = (fine: number, parts: number): Fineness => {
    const last = Math.max(0, Math.log2(fine / parts));
    if (need.level >= last) Object.assign(need, { level: last, on: 0 });
    return need;
  };

  return {
    ...{ object, field, shadeUniforms },
    update(camera, time, height, isAll = false) {
      camera.updateMatrixWorld();
      eye.setFromMatrixPosition(camera.matrixWorld);
      nose.set(0, 0, -1).transformDirection(camera.matrixWorld);
      clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      cone.setFromProjectionMatrix(clip);
      // At speed the sides of the sky come round to the front, so nothing may be left out.
      const isCut = !isAll && ctx.shared.uRelBeta.value === 0;
      field.update(eye.x, eye.y, eye.z, time);
      boxes.follow(eye, nose);
      const { data } = field;
      numbers.set(data);
      places.needsUpdate = true;
      const perRadian = height / (2 * Math.tan((camera.fov * Math.PI) / 360));
      for (const one of made) {
        one.seen?.clear();
        one.ground?.clear();
        for (const [b, { crowd, ground }] of one.shade.entries())
          if (boxes.boxes[b]!.isDue) (crowd ?? ground)!.clear();
      }
      for (let i = 0, o = 0; i < field.count; i++, o += PER_ROCK) {
        const r = data[o + 3]!;
        if (r <= 0) continue;
        const [x, y, z, kind] = [data[o]!, data[o + 1]!, data[o + 2]!, data[o + 8]!];
        const one = made.find(({ set }) => kind < set.first + set.spec.shapes)!;
        const { fine } = one.set.spec;
        ball.center.set(x, y, z);
        // A stretched rock reaches farther than its size.
        ball.radius = r * 1.6;
        const off = Math.max(ball.center.distanceTo(eye) - r, r * 0.1);
        const across = (r * perRadian) / off;
        if (one.ground) {
          place.at.set(x, y, z);
          place.size = r;
          place.turn.set(data[o + 4]!, data[o + 5]!, data[o + 6]!, data[o + 7]!);
          const px = isLighter ? TUNING.groundSide.light : TUNING.groundSide.drawn;
          one.ground.add(i, place, eye, perRadian, px, isCut ? inPicture : null);
        } else if (across >= least.picture && (!isCut || cone.intersectsSphere(ball))) {
          finenessOf(across, side.picture, fine, need);
          one.seen?.add(i, notCoarser(fine, coarsest.picture));
        }
        for (const [b, box] of boxes.boxes.entries()) {
          if (!box.isDue) continue;
          const texels = r / box.texel;
          if (texels < least.shade || !boxes.touches(box, x, y, z, ball.radius)) continue;
          const { crowd, ground } = one.shade[b]!;
          crowd?.add(i, shadeNeed(texels, fine, b));
          const inBox = ({ center: c, radius }: Sphere) =>
            boxes.touches(box, c.x, c.y, c.z, radius);
          ground?.add(i, place, eye, perRadian, TUNING.groundShade, inBox);
        }
      }
      for (const one of made) {
        one.seen?.finish();
        one.ground?.finish();
        for (const [b, { crowd, ground }] of one.shade.entries())
          if (boxes.boxes[b]!.isDue) (crowd ?? ground)!.finish();
      }
    },
    setSun(toSun, away, at = null) {
      boxes.turn(toSun);
      toBack.copy(away).normalize();
      if (at) uSunAt.value.set(at.x, at.y, at.z, 1);
      else uSunAt.value.w = 0;
    },
    setRings(all) {
      for (let i = 0; i < RINGS; i++) {
        const ring = all[i];
        const shine = rings.uRingLight.value[i]!.setScalar(0);
        if (!ring) continue;
        const { middle, normal, radius, color, gain } = ring;
        rings.uRing.value[i]!.set(middle.x, middle.y, middle.z, radius);
        rings.uRingAxis.value[i]!.copy(normal);
        shine.set(color.r, color.g, color.b).multiplyScalar(gain);
      }
    },
    contextRestored() {
      void stock.again(spec.rest);
    },
    setLight(isLight) {
      isLighter = isLight;
      side = isLight ? TUNING.side.light : fullSide;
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
      for (const [b, box] of boxes.boxes.entries()) {
        if (!box.isDue) continue;
        box.isDue = false;
        renderer.setRenderTarget(box.target);
        renderer.clear();
        for (const { shade } of made) renderer.render(shade[b]!.scene, STILL);
      }
      renderer.setRenderTarget(before);
      renderer.autoClear = autoClear;
    },
    stats: () => ({
      rocks: field.count,
      triangles: made.reduce((n, s) => n + (s.seen ?? s.ground)!.triangles, 0),
      shadeTriangles: made.reduce(
        (n, s) => n + s.shade.reduce((m, { crowd, ground }) => m + (crowd ?? ground)!.triangles, 0),
        0,
      ),
    }),
    dispose() {
      for (const { square, seen, ground, shade } of made) {
        seen?.dispose();
        ground?.dispose();
        for (const { crowd, ground } of shade) (crowd ?? ground)!.dispose();
        square?.dispose();
      }
      boxes.dispose();
      places.dispose();
      stock.release();
    },
  };
}
