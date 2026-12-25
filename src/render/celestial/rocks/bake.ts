import {
  FloatType,
  HalfFloatType,
  type IUniform,
  LinearFilter,
  LinearMipmapLinearFilter,
  NearestFilter,
  RedFormat,
  RepeatWrapping,
  RGFormat,
  type Texture,
  Vector3,
  Vector4,
  WebGLArrayRenderTarget,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { FullscreenPass } from '../../post/fullscreen';
import colourFrag from './glsl/colour.frag.glsl?raw';
import grainFrag from './glsl/grain.frag.glsl?raw';
import heightFrag from './glsl/height.frag.glsl?raw';
import horizonFrag from './glsl/horizon.frag.glsl?raw';
import normalFrag from './glsl/normal.frag.glsl?raw';
import { CUTS, faceWay, holesNear, LIP, type RockShape, YOUNG } from './shape';

/** The pictures that rocks are drawn from, made once by the graphics card: every sum for a rock is done here. */

export interface RockPictures {
  shapes: readonly RockShape[];
  /** Parts of the finest net along a face. */
  fine: number;
  /** How far out each corner of the finest net is. */
  corners: Texture;
  normals: Texture;
  tints: Texture;
  /** How high the rock itself stands up round each place: four ways, and four more. */
  highA: Texture;
  highB: Texture;
  /** Share of a picture that the face itself fills. The rest is its rim. */
  share: number;
  dispose(): void;
}

export interface BakeSpec {
  shapes: readonly RockShape[];
  /** Texels along a picture of a face, with its rim. The pictures for colour and shade have half as many. */
  size: number;
  /** A power of two. */
  fine: number;
}

const TUNING = {
  /** Texels round a face, as a share of the picture. */
  rim: 1 / 64,
  /** Tiles along a side for each so many texels, four at most: only the craters near a tile are looked at. */
  tile: { texels: 256, most: 4 },
  holes: 96,
  broken: 0.85,
  grain: 0.0085,
  horizon: { STEPS: 14, NEAREST: '0.006', FARTHEST: '0.9' },
  stone: { size: 512, SLOPE: '0.16' },
} as const;

const value = <T>(v: T): IUniform<T> => ({ value: v });
const FACES = [0, 1, 2, 3, 4, 5] as const;

interface PictureOptions {
  format?: typeof RedFormat | typeof RGFormat;
  type?: typeof FloatType | typeof HalfFloatType;
  isSmooth: boolean;
}

function picture(size: number, layers: number, { format, type, isSmooth }: PictureOptions) {
  return new WebGLArrayRenderTarget(size, size, layers, {
    ...(format && { format }),
    ...(type && { type }),
    depthBuffer: false,
    generateMipmaps: false,
    minFilter: isSmooth ? LinearMipmapLinearFilter : NearestFilter,
    magFilter: isSmooth ? LinearFilter : NearestFilter,
  });
}

/** Works in small parts, so that a page can draw frames in between: each `next()` is one part. */
export function* bakeRocks(
  renderer: WebGLRenderer,
  glsl: (source: string) => string,
  { shapes, size, fine }: BakeSpec,
): Generator<void, RockPictures> {
  const { tile, holes, broken, grain, horizon } = TUNING;
  const tiles = Math.min(tile.most, Math.ceil(size / tile.texels));
  const layers = shapes.length * 6;
  const half = size / 2;
  const rim = size * TUNING.rim;
  const inner = size - 2 * rim;
  const heights = picture(size, layers, { format: RedFormat, type: FloatType, isSmooth: false });
  const corners = picture(fine + 1, layers, {
    format: RedFormat,
    type: FloatType,
    isSmooth: false,
  });
  const normals = picture(size, layers, { format: RGFormat, type: HalfFloatType, isSmooth: true });
  const tints = picture(half, layers, { isSmooth: true });
  const highA = picture(half, layers, { isSmooth: true });
  const highB = picture(half, layers, { isSmooth: true });

  const shape = {
    uSeed: value(0),
    uCuts: value(Array.from({ length: CUTS }, () => new Vector4())),
    uHoles: value(Array.from({ length: holes }, () => new Vector4())),
    uDeep: value(new Array<number>(holes).fill(0)),
    uHoleCount: value(0),
    uBroken: value(broken),
    uRough: value(1),
    uFace: value(0),
    uInner: value(inner),
    uRim: value(rim),
    uAdd: value(0.5),
    uYoung: value(Array.from({ length: YOUNG }, () => new Vector4())),
    uGrain: value<number>(grain),
  };
  const read = {
    ...{ uHeight: value<Texture>(heights.texture), uFace: value(0), uLayer: value(0) },
    ...{ uFirst: value(0), uInner: value(inner), uRim: value(rim), uOwn: value(0.5) },
    ...{ uStretch: value(new Vector3()), uHalf: value(0) },
  };
  const defines = { CUTS, HOLES: holes, YOUNG, LIP: LIP.toFixed(3) };
  const height = new FullscreenPass(glsl(heightFrag), shape, { defines });
  const colour = new FullscreenPass(glsl(colourFrag), shape, { defines });
  const normal = new FullscreenPass(`precision highp sampler2DArray;\n${glsl(normalFrag)}`, read);
  const high = new FullscreenPass(`precision highp sampler2DArray;\n${glsl(horizonFrag)}`, read, {
    defines: { ...horizon },
  });

  const setHoles = (own: RockShape['holes']) => {
    if (own.length > holes) throw new Error(`${own.length} craters near one tile of a rock`);
    own.forEach(({ way, wide, deep }, i) => {
      shape.uHoles.value[i]!.set(...way, wide);
      shape.uDeep.value[i] = deep;
    });
    shape.uHoleCount.value = own.length;
  };
  /** Draws one face in tiles, each with the craters that touch it. */
  function* inTiles(
    pass: typeof height,
    to: WebGLArrayRenderTarget,
    layer: number,
    one: RockShape,
    face: number,
    [own, edge, add]: readonly [inner: number, rim: number, add: number],
  ): Generator<void> {
    shape.uInner.value = own;
    shape.uRim.value = edge;
    shape.uAdd.value = add;
    shape.uFace.value = face;
    to.scissorTest = true;
    const side = to.width / tiles;
    const at = (t: number) => ((t - edge) / own) * 2 - 1;
    for (let y = 0; y < tiles; y++)
      for (let x = 0; x < tiles; x++) {
        const middle = faceWay(face, at((x + 0.5) * side), at((y + 0.5) * side));
        // A tile is widest, seen from the middle of the ball, at the middle of the face.
        const radius = (Math.SQRT2 * (side / own) * Math.PI) / 4;
        setHoles(holesNear(one, middle, radius));
        const [left, low] = [Math.floor(x * side), Math.floor(y * side)];
        to.scissor.set(left, low, Math.ceil(side) + 1, Math.ceil(side) + 1);
        pass.render(renderer, to, layer);
        if (x === tiles - 1) yield;
      }
    to.scissorTest = false;
  }

  for (const [s, one] of shapes.entries()) {
    shape.uSeed.value = one.seed;
    shape.uRough.value = one.rough;
    one.cuts.forEach(({ way, at }, i) => void shape.uCuts.value[i]!.set(...way, at));
    shape.uYoung.value.forEach((v, i) => {
      const own = one.young[i];
      if (own) v.set(...own.way, own.wide);
      else v.setScalar(0);
    });
    read.uStretch.value.set(...one.stretch);
    read.uFirst.value = s * 6;
    for (const face of FACES) {
      const layer = s * 6 + face;
      shape.uGrain.value = grain;
      yield* inTiles(height, heights, layer, one, face, [inner, rim, 0.5]);
      shape.uGrain.value = 0;
      yield* inTiles(height, corners, layer, one, face, [fine, 0, 0]);
      yield* inTiles(colour, tints, layer, one, face, [inner / 2, rim / 2, 0.5]);
    }
    for (const face of FACES) {
      read.uFace.value = face;
      read.uLayer.value = s * 6 + face;
      normal.render(renderer, normals, s * 6 + face);
      for (const [k, to] of [highA, highB].entries()) {
        read.uHalf.value = k;
        high.render(renderer, to, s * 6 + face);
      }
      yield;
    }
  }
  // The smaller copies are made once, when every layer is there.
  const smooth = [normals, tints, highA, highB];
  for (const { texture } of smooth) {
    makeSmaller(renderer, texture);
    yield;
  }
  heights.dispose();
  for (const pass of [height, colour, normal, high]) pass.dispose();
  return {
    ...{ shapes, fine, corners: corners.texture, normals: normals.texture, tints: tints.texture },
    ...{ highA: highA.texture, highB: highB.texture, share: inner / size },
    dispose() {
      for (const one of [corners, ...smooth]) one.dispose();
    },
  };
}

function makeSmaller(renderer: WebGLRenderer, texture: Texture): void {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const own = (renderer.properties.get(texture) as { __webglTexture: WebGLTexture }).__webglTexture;
  renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, own);
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  renderer.state.unbindTexture();
}

/** A piece of stone that repeats: for what is finer than the pictures of the rocks. */
export function bakeStone(renderer: WebGLRenderer): WebGLRenderTarget {
  const { size, SLOPE } = TUNING.stone;
  const to = new WebGLRenderTarget(size, size, {
    ...{ depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter },
    ...{ wrapS: RepeatWrapping, wrapT: RepeatWrapping, anisotropy: 4 },
  });
  const pass = new FullscreenPass(grainFrag, { uSize: value(size) }, { defines: { SLOPE } });
  const before = renderer.getRenderTarget();
  pass.render(renderer, to);
  renderer.setRenderTarget(before);
  pass.dispose();
  return to;
}
