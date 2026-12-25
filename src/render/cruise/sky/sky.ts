import {
  type Camera,
  Color,
  CubeCamera,
  type CubeTexture,
  GLSL3,
  Group,
  Matrix3,
  Mesh,
  NoBlending,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  type WebGLCubeRenderTarget,
} from 'three';
import type { CruiseBackdrop, PaletteId, SkyPlace } from '@/contracts';
import { BAKE_ORDER, type Bake } from '../../core/bakeQueue';
import { PALETTES } from '../../core/palettes';
import type { BodyViewFrame, RenderContext } from '../../core/types';
import { installRelativityLUTs } from '../../relativity/uniforms';
import { DeepSky } from '../deep/deep-sky';
import { GAS_LUT_DEFINES, makeGasLUT } from '../gas';
import { FACES, makeCube, SkyBaker, type SkyMaps } from './bake';
import { skyPieces, starDensityAt } from './galaxy';
import faceVert from './glsl/face.vert.glsl?raw';
import screenVert from './glsl/screen.vert.glsl?raw';
import shadeChunk from './glsl/shade.glsl?raw';
import skyFrag from './glsl/sky.frag.glsl?raw';
import { HalfSky } from './half';
import { darkness, placeLook } from './place';
import { SkyStars } from './stars';

const TUNING = {
  /** Size of the finished picture for lensing and reflections, pixels per face. */
  cubeMapSize: 512,
  /** GPU time of one strip of the sky and of one side of that picture on a laptop, ms, until it is measured. */
  strip: 3,
  side: 1,
  /** Redraw that picture after this much progress along the leg. */
  cubeMapStep: 0.2,
  /** Exponent that deepens the pale accent colours for use in gas. */
  vivid: 1.8,
  /** Deep blue mixed into the darks of every region, sRGB, and how much of it. */
  indigo: { color: 0x18144f, deep: 0.6, haze: 0.45 },
  /** A region whose middle colour is darker than this, linear, takes the colour of its accent. */
  colourless: 0.12,
  /** Share of the region's painted colour in the gas at rest. It fades as beta^4. */
  paint: 0.8,
  /**
   * Brightest the glow can get among sparse stars and among dense ones. The eye adapts to a bright
   * sky, so the same brightness on screen allows more light near the core. `fast` is the share taken off
   * towards light speed, where the glow ahead turns blue-white. sky-brightness checks it.
   */
  glowCap: { sparse: 0.295, dense: 0.58, from: 0.35, to: 0.75, fast: 0.42 },
};

const DEFINES = {
  STARLIGHT: '1.0',
  /** How much the colour of the glow deepens where it is held back. */
  GLOW_DEEPEN: '0.5',
  /** How sharply the glow meets its limit. Lower keeps more shape in the bright parts. */
  GLOW_KNEE: '1.4',
  /** Painted starlight near rest: the faint band, the bulge, and its heart. */
  BAND_FAINT: 'vec3(1.0, 0.36, 0.34)',
  BAND_MID: 'vec3(1.0, 0.44, 0.17)',
  BAND_HEART: 'vec3(1.0, 0.68, 0.30)',
  /** Colour between the painted starlight and the shifted one, and how much of it shows. */
  BAND_TURN: 'vec3(1.0, 0.42, 0.85)',
  BAND_TURN_SHARE: '0.6',
  /** How soon a shift ends the painted starlight. */
  BAND_RANGE: '1.3',
  /** How far the limit goes by brightness to the eye instead of by the brightest channel. */
  EYE: '0.7',
  HAZE: '0.32',
  /** Most dust that can shine in one direction. */
  HAZE_MOST: '0.5',
  HAZE_K: '7500.0',
  GAS: '0.6',
  LINE_HAZE: '0.3',
  /** Brightness of the darks near light speed, and what the painted look near rest adds. */
  FLOOR_FAST: '0.15',
  FLOOR_PAINT: '0.5',
  /** Brightness of the region's painted colour in the gas, and how soon a shift ends it. */
  TINT_GAIN: '1.8',
  TINT_RANGE: '1.8',
  /** The compressed brightness exponent that the gas table already contains (../gas.ts). */
  GAS_LUT_GAIN: '2.4',
};

export interface CruiseSky {
  /** Add to the Cruise scene. Draws behind everything. */
  object: Group;
  /**
   * Call every frame before the main pass, after the relativity uniforms are set. `progress` is 0..1 along the leg.
   * While anything of the sky is missing, this also keeps its turn in the queue of bakes.
   */
  update(frame: Pick<BodyViewFrame, 'dt'>, progress: number): void;
  /** Keeps its turn in the queue of bakes in a frame that does not show it yet. */
  want(): void;
  /** Works out the colours of the sky for this camera, just before the frame. Without it the frame does, at a higher cost. */
  prepare(camera: Camera): void;
  /** The system the leg leads to, as soon as it is known. Its sky fades in along the leg. */
  headFor(place: SkyPlace): void;
  /** The sky at rest as a finished picture, linear HDR, without the point stars. */
  readonly cubeMap: CubeTexture | null;
  /** Finish the bake now, all of it or only the start of the leg. For shots and loading screens. */
  bakeNow(part: 'start' | 'all'): void;
  /** Redraw everything after a lost context. */
  contextRestored(): void;
  dispose(): void;
}

/** The Milky Way from inside and the star field, for one leg. `from` is the system it leaves. */
export function createCruiseSky(
  backdrop: CruiseBackdrop,
  ctx: RenderContext,
  from?: SkyPlace,
  /** Share of the full size of the nebulas. Without a graphics card a full one takes minutes, so stills take less. */
  detail = 1,
): CruiseSky {
  if (!ctx.shared.uBlackbodyLUT.value || !ctx.shared.uSpectrumLUT.value)
    installRelativityLUTs(ctx.shared);
  ctx.registerChunk('skyshade', shadeChunk);

  const baker = new SkyBaker(ctx, backdrop, from);
  const gasLines = makeGasLUT();
  const quad = new PlaneGeometry(2, 2);
  const looks = [regionLook(backdrop.paletteFrom, from), regionLook(backdrop.paletteTo)];
  const sky = {
    uLightA: { value: baker.preview.light.texture },
    uGasA: { value: baker.preview.gas.texture },
    uLightB: { value: baker.preview.light.texture },
    uGasB: { value: baker.preview.gas.texture },
    uMix: { value: 0 },
    uPaint: { value: TUNING.paint },
    uGlowCap: { value: TUNING.glowCap.sparse },
    uDeep: { value: new Color() },
    uCloudDark: { value: new Color() },
    uCloudLight: { value: new Color() },
    uTintH: { value: new Color() },
    uTintO: { value: new Color() },
    uTintBright: { value: new Color() },
    uGasLines: { value: gasLines },
  };
  const stars = new SkyStars(ctx, backdrop, { uGasA: sky.uGasA, uGasB: sky.uGasB }, from);
  const common = {
    glslVersion: GLSL3,
    fragmentShader: ctx.glsl(skyFrag),
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
  };
  // The rest picture shares the other uniforms, so the limit at speed is a separate one.
  const capAtSpeed = { value: TUNING.glowCap.sparse };
  const defines = { ...DEFINES, ...GAS_LUT_DEFINES };
  const half = new HalfSky(ctx);
  const material = new ShaderMaterial({
    ...common,
    vertexShader: screenVert,
    uniforms: { ...ctx.shared, ...sky, ...half.uniforms, uGlowCap: capAtSpeed },
    defines,
  });
  const face = { value: new Matrix3() };
  const restMaterial = new ShaderMaterial({
    ...common,
    vertexShader: faceVert,
    uniforms: {
      ...ctx.shared,
      ...sky,
      uRelBeta: { value: 0 },
      uRelGamma: { value: 1 },
      uPaint: { value: TUNING.paint },
      uFace: face,
      uWide: { value: 1 },
    },
    defines: { ...defines, AT_REST: '' },
  });

  const mesh = new Mesh(quad, material);
  mesh.name = 'milky-way';
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  half.serve(mesh);
  const object = new Group();
  object.name = 'cruise-sky';
  // The far things that need finer detail than the cube maps hold.
  const pieces = skyPieces(backdrop.seed);
  const deep = new DeepSky(ctx, backdrop.seed, from, placeLook(from, pieces), detail);
  object.add(mesh, stars.object, deep.object);

  let picture: WebGLCubeRenderTarget | null = null;
  /** Progress at which the picture was drawn, and how many of its sides are. */
  let pictureAt = Number.NEGATIVE_INFINITY;
  let sides = 0;
  let isPictureWhole = false;
  let hasDeep = false;
  const camera = new OrthographicCamera();
  const restMesh = new Mesh(quad, restMaterial);
  restMesh.frustumCulled = false;

  // The same far things at rest, seen all round.
  const around = new Scene();
  let eye: CubeCamera | null = null;
  const drawDeep = (target: WebGLCubeRenderTarget) => {
    const { renderer, shared } = ctx;
    eye ??= new CubeCamera(0.5, 60_000, target);
    const [beta, gamma, { autoClear }] = [shared.uRelBeta.value, shared.uRelGamma.value, renderer];
    shared.uRelBeta.value = 0;
    shared.uRelGamma.value = 1;
    renderer.autoClear = false;
    eye.position.copy(shared.uRelCamPos.value);
    around.add(deep.object);
    eye.update(renderer, around);
    object.add(deep.object);
    renderer.autoClear = autoClear;
    shared.uRelBeta.value = beta;
    shared.uRelGamma.value = gamma;
  };

  /** One side of it. */
  const drawPicture = () => {
    const { renderer } = ctx;
    picture ??= makeCube(TUNING.cubeMapSize);
    face.value.fromArray([...FACES[sides]!]);
    const isLast = ++sides === FACES.length;
    renderer.setRenderTarget(picture, sides - 1);
    renderer.render(restMesh, camera);
    if (isLast) drawDeep(picture);
    isPictureWhole ||= isLast;
    return !isLast;
  };
  const strips = (part: 'start' | 'end', order: number) =>
    ctx.bakes.add({
      ...{ name: 'sky-strip', order, ms: TUNING.strip, isLazy: true, meshes: baker.meshes },
      slice() {
        // Both ends are painted over the same scratch textures, so the end never comes in between.
        baker.advance(baker.startReady ? part : 'start');
        return !(part === 'start' ? baker.startReady : baker.endReady);
      },
    });
  const start = strips('start', BAKE_ORDER.sky);
  const end = strips('end', BAKE_ORDER.later);
  let rest: Bake | null = null;
  const want = () => {
    if (!start.isDone) start.want();
    else if (!end.isDone) end.want();
    else if (!deep.isDone) deep.want();
    else rest?.want();
  };

  const show = (a: SkyMaps, b: SkyMaps) => {
    sky.uLightA.value = a.light.texture;
    sky.uGasA.value = a.gas.texture;
    sky.uLightB.value = b.light.texture;
    sky.uGasB.value = b.gas.texture;
  };

  const refresh = (progress: number) => {
    const t = Math.min(1, Math.max(0, progress));
    const start = baker.startReady ? baker.start : baker.preview;
    show(start, baker.endReady ? baker.end : start);
    sky.uMix.value = t;
    sky.uPaint.value = TUNING.paint * (1 - ctx.shared.uRelBeta.value ** 4);
    for (const key of [
      'uDeep',
      'uCloudDark',
      'uCloudLight',
      'uTintH',
      'uTintO',
      'uTintBright',
    ] as const)
      sky[key].value.lerpColors(looks[0]![key], looks[1]![key], t);
    sky.uGlowCap.value = glowCap(starDensityAt(backdrop, t), 0);
    capAtSpeed.value = glowCap(starDensityAt(backdrop, t), ctx.shared.uRelBeta.value);
    stars.update(t);
    return t;
  };

  baker.finishPreview();
  refresh(0);

  return {
    object,
    update(frame, progress) {
      half.forget();
      want();
      const t = refresh(progress);
      deep.update(t, frame.dt);
      // What stands far away is painted after the sky, and the picture is then drawn once more.
      const isNew = deep.isDone && !hasDeep;
      if (!end.isDone || (!isNew && Math.abs(t - pictureAt) <= TUNING.cubeMapStep)) return;
      hasDeep = deep.isDone;
      pictureAt = t;
      sides = 0;
      if (rest) rest.again();
      else
        rest = ctx.bakes.add({
          ...{ name: 'sky-picture', order: BAKE_ORDER.sky, ms: TUNING.side, isLazy: true },
          ...{ meshes: [restMesh], slice: drawPicture },
        });
    },
    want,
    prepare: (camera) => half.draw(camera),
    headFor(place) {
      looks[1] = regionLook(backdrop.paletteTo, place);
      baker.headFor(place);
      end.again();
      stars.headFor(place);
      deep.headFor(place, placeLook(place, pieces));
      hasDeep = false;
    },
    get cubeMap() {
      return isPictureWhole ? picture!.texture : null;
    },
    bakeNow(part) {
      start.finish();
      if (part === 'all') end.finish();
      deep.finish(part);
      refresh(sky.uMix.value);
    },
    contextRestored() {
      gasLines.needsUpdate = true;
      baker.restart();
      baker.finishPreview();
      deep.contextRestored();
      hasDeep = false;
      start.again();
      end.again();
      isPictureWhole = false;
      pictureAt = Number.NEGATIVE_INFINITY;
      refresh(sky.uMix.value);
    },
    dispose() {
      object.removeFromParent();
      for (const bake of [start, end, rest]) bake?.cancel();
      baker.dispose();
      deep.dispose();
      half.dispose();
      stars.dispose();
      gasLines.dispose();
      picture?.dispose();
      quad.dispose();
      material.dispose();
      restMaterial.dispose();
    },
  };
}

function glowCap(density: number, beta: number): number {
  const { sparse, dense, from, to, fast } = TUNING.glowCap;
  const crowded = Math.min(1, Math.max(0, (density - from) / (to - from)));
  return (sparse + (dense - sparse) * crowded) * (1 - fast * beta);
}

const full = (c: Color) => c.clone().multiplyScalar(1 / Math.max(c.r, c.g, c.b));

/** Colours a region gives to its gas and dust. Starlight is never tinted. */
function regionLook(region: PaletteId, place?: SkyPlace) {
  const id = place?.palette ?? region;
  const second = place?.accent;
  const accentGas = second ? full(PALETTES[second][2] as Color) : null;
  const [deep, shadow, mid, bright, accent] = PALETTES[id] as [Color, Color, Color, Color, Color];
  const vivid = (c: Color) => {
    const f = full(c);
    return f.setRGB(f.r ** TUNING.vivid, f.g ** TUNING.vivid, f.b ** TUNING.vivid);
  };
  const indigo = new Color(TUNING.indigo.color);
  // A region that is nearly black has no colour of its own to give: its gas glows in the accent.
  const colourless = Math.max(mid.r, mid.g, mid.b) < TUNING.colourless;
  return {
    uDeep: deep.clone().lerp(indigo, TUNING.indigo.deep).multiplyScalar(darkness(place)),
    uCloudDark: shadow.clone().lerp(indigo, TUNING.indigo.haze),
    uCloudLight: bright.clone().lerp(mid, 0.5),
    uTintH: colourless && accentGas ? accentGas : full(mid),
    uTintO: colourless && accentGas ? full(mid) : (accentGas ?? vivid(accent)),
    uTintBright: full(colourless && second ? (PALETTES[second][3] as Color) : bright),
  };
}
