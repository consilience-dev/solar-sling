import {
  GLSL3,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix3,
  Mesh,
  NearestFilter,
  NoBlending,
  OrthographicCamera,
  PlaneGeometry,
  RGBAFormat,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  WebGLCubeRenderTarget,
  WebGLRenderTarget,
} from 'three';
import type { CruiseBackdrop, QualityTier } from '@/contracts';
import { makeRng } from '@/core/prng';
import type { RenderContext } from '../../core/types';
import {
  galacticPosition,
  MAX_PIECES,
  pieceUniforms,
  type SkyPiece,
  skyGain,
  skyPieces,
} from './galaxy';
import bakeFrag from './glsl/bake.frag.glsl?raw';
import copyFrag from './glsl/copy.frag.glsl?raw';
import faceVert from './glsl/face.vert.glsl?raw';
import galaxyChunk from './glsl/galaxy.glsl?raw';
import heroChunk from './glsl/hero.glsl?raw';
import { type PlaceLook, placeLook, type SkyPlace } from './place';

/** `bands`: a face is baked in this many strips, one per frame, so that no frame does much work. */
export const BAKE_TIERS = {
  low: { size: 256, steps: 24, octaves: 2, bands: 1 },
  medium: { size: 512, steps: 24, octaves: 3, bands: 2 },
  high: { size: 512, steps: 40, octaves: 3, bands: 2 },
  ultra: { size: 1024, steps: 40, octaves: 4, bands: 8 },
} satisfies Record<QualityTier, { size: number; steps: number; octaves: number; bands: number }>;

/** A small quick version, drawn at once so the leg can start before the real one is ready. */
const PREVIEW = { size: 64, steps: 24, octaves: 2, bands: 1 };

const TUNING = {
  seedSpread: 40,
  /** Strength of the painted hydrogen and oxygen clouds per region, by distance from the centre in ly. */
  clouds: [
    [1000, 0.5, 0.42],
    [10_000, 0.95, 0.85],
    [30_000, 0.8, 0.7],
  ] as ReadonlyArray<readonly [ly: number, hydrogen: number, oxygen: number]>,
};

/** Constants of the galaxy model, thousands of ly and kelvin. 06-galaxy-and-systems section 6. */
const MODEL = {
  /** Optical depth of the subject's dust for the point stars, and the share of the galaxy's own. */
  HIDE: '3.0',
  GALAXY_HIDE: '0.12',
  /** How far the band of a galaxy sky leans. The same as bandTilt in stars.ts. */
  BAND_TILT: '0.8',
  LANES: '0.85',
  LANE_SCALE: '1.6',
  LANE_STRETCH: '5.0',
  LANE_LATITUDE: '14.0',
  ARM_R0: '26.0',
  ARM_TAN_PITCH: '0.21256',
  ARM_INNER: 'vec2(6.0, 11.0)',
  ARM_OUTER: 'vec2(42.0, 52.0)',
  DISC: '0.30',
  DISC_R: '8.5',
  DISC_H: '1.0',
  DISC_HOLE: '4.0',
  DISC_K: '5500.0',
  BULGE: '1.5',
  BULGE_HEART: '9.0',
  BULGE_HEART_R: '0.75',
  BULGE_R: '2.5',
  BULGE_FLATTEN: '0.6',
  BULGE_K: '4300.0',
  NUCLEAR_DISC: '700.0',
  NUCLEAR_DISC_R: '0.32',
  NUCLEAR_DISC_H: '0.08',
  NUCLEUS: '1400000.0',
  NUCLEUS_R: '0.06',
  NUCLEUS_CORE: '0.002',
  NUCLEUS_K: '4500.0',
  YOUNG: '0.5',
  YOUNG_R: '11.0',
  YOUNG_H: '0.35',
  YOUNG_K: '9000.0',
  YOUNG_CORE: '10.0',
  GAS_ARM: '2.6',
  GAS_H: '0.25',
  GAS_CORE: '10.0',
  DUST: '2.4',
  DUST_R: '14.0',
  DUST_H: '0.3',
  DUST_CORE: '15.0',
  MOLECULAR_R: '0.33',
  MOLECULAR_W: '0.12',
  MOLECULAR_H: '0.035',
  CUSP_YOUNG: '0.07',
  TORUS_R: '0.009',
  TORUS_W: '0.005',
  TORUS_H: '0.0025',
  DUST_TORUS: '420.0',
  GAS_TORUS: '26000.0',
  CLOUD_CORE: '0.004',
  CLOUD_DETAIL: '13.0',
  CLOUD_FLATTEN: '1.7',
  MARCH_NEAR: '0.02',
  MARCH_FAR: '70.0',
  MISS_MIN: '0.0008',
  REDDEN: '0.38',
  CONTRAST: '1.25',
  RESOLVED: '0.2',
  STROKE: '0.012',
  STROKE_SCALE: '7.0',
  CLOUD_SCALE: '1.5',
  CLOUD_LATITUDE: '7.0',
  THIN_GAS: '0.028',
  CLOUD_HAZE: '0.45',
  CLUSTER_K: '0.52',
  SPIRAL_TILT: '0.5',
  COMPANION: '0.4',
  COMPANION_A: 'vec4(0.72, -0.545, -0.43, 0.075)',
  COMPANION_B: 'vec4(0.45, -0.70, -0.555, 0.045)',
};

/** Columns take (s, t, 1) on a cube face to a direction, in OpenGL's face order. */
export const FACES = [
  [0, 0, -1, 0, -1, 0, 1, 0, 0],
  [0, 0, 1, 0, -1, 0, -1, 0, 0],
  [1, 0, 0, 0, 0, 1, 0, 1, 0],
  [1, 0, 0, 0, 0, -1, 0, -1, 0],
  [1, 0, 0, 0, -1, 0, 0, 0, 1],
  [-1, 0, 0, 0, -1, 0, 0, 0, -1],
] as const;

/** The two cube maps of one place in the galaxy. Layout in bake.frag.glsl. */
export interface SkyMaps {
  light: WebGLCubeRenderTarget;
  gas: WebGLCubeRenderTarget;
}

interface Job {
  maps: SkyMaps;
  spec: { size: number; steps: number; octaves: number; bands: number };
  radiusLy: number;
  lateral: number;
  look: PlaceLook;
  step: number;
  done: boolean;
}

export const makeCube = (size: number): WebGLCubeRenderTarget => {
  const cube = new WebGLCubeRenderTarget(size, {
    format: RGBAFormat,
    type: HalfFloatType,
    minFilter: LinearMipmapLinearFilter,
    magFilter: LinearFilter,
    generateMipmaps: false,
    depthBuffer: false,
  });
  return cube;
};

/**
 * Integrates the galaxy model into cube maps, one strip per call to `advance`. The start of the
 * leg is available at once as a small preview, then sharp, then the end of the leg.
 */
export class SkyBaker {
  readonly preview: SkyMaps;
  readonly start: SkyMaps;
  readonly end: SkyMaps;
  private readonly jobs: Job[];
  private readonly pieces: SkyPiece[];
  private readonly scratch: WebGLRenderTarget;
  private readonly bake: ShaderMaterial;
  private readonly copy: ShaderMaterial;
  private readonly quad: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly camera = new OrthographicCamera();

  constructor(
    private readonly ctx: RenderContext,
    backdrop: CruiseBackdrop,
    from?: SkyPlace,
  ) {
    const spec = BAKE_TIERS[ctx.quality.tier];
    const maps = (size: number): SkyMaps => ({ light: makeCube(size), gas: makeCube(size) });
    this.preview = maps(PREVIEW.size);
    this.start = maps(spec.size);
    this.end = maps(spec.size);
    this.pieces = skyPieces(backdrop.seed);
    const start = {
      radiusLy: backdrop.radiusLyFrom,
      lateral: backdrop.lateralFrom,
      look: placeLook(from, this.pieces),
    };
    const end = {
      radiusLy: backdrop.radiusLyTo,
      lateral: backdrop.lateralTo,
      look: placeLook(undefined, this.pieces),
    };
    this.jobs = [
      { maps: this.preview, spec: PREVIEW, ...start, step: 0, done: false },
      { maps: this.start, spec, ...start, step: 0, done: false },
      { maps: this.end, spec, ...end, step: 0, done: false },
    ];
    // WebGL can draw to two textures at once, but three.js cannot do that for cube faces.
    this.scratch = new WebGLRenderTarget(spec.size, spec.size, {
      count: 2,
      format: RGBAFormat,
      type: HalfFloatType,
      minFilter: NearestFilter,
      magFilter: NearestFilter,
      depthBuffer: false,
    });

    ctx.registerChunk('galaxy', galaxyChunk);
    ctx.registerChunk('skyhero', heroChunk);
    const rng = makeRng(backdrop.seed).fork('sky');
    const spread = TUNING.seedSpread;
    const slots = pieceUniforms([]);
    this.bake = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: faceVert,
      fragmentShader: ctx.glsl(bakeFrag),
      uniforms: {
        uFace: { value: new Matrix3() },
        uShip: { value: new Vector3() },
        uSeed: {
          value: new Vector3(rng.range(0, spread), rng.range(0, spread), rng.range(0, spread)),
        },
        // The arms belong to the galaxy, not to the leg.
        uArmTurn: { value: 0.55 },
        uGain: { value: new Vector2() },
        uClouds: { value: new Vector2() },
        uPieceAt: { value: slots.at },
        uPieceLook: { value: slots.look },
        uMood: { value: new Vector3() },
        uHeroAt: { value: new Vector4() },
        uHeroLook: { value: new Vector4() },
        uHeroStars: { value: new Vector2() },
      },
      defines: { ...MODEL, PIECES: MAX_PIECES, HALF_STEPS: 1, CLOUD_OCTAVES: 1 },
      depthTest: false,
      depthWrite: false,
      blending: NoBlending,
    });
    this.copy = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: faceVert,
      fragmentShader: copyFrag,
      uniforms: { uFace: { value: new Matrix3() }, uSource: { value: null } },
      depthTest: false,
      depthWrite: false,
      blending: NoBlending,
    });
    this.quad = new Mesh(new PlaneGeometry(2, 2), this.bake);
    this.quad.frustumCulled = false;
  }

  get startReady(): boolean {
    return this.jobs[1]!.done;
  }
  get endReady(): boolean {
    return this.jobs[2]!.done;
  }

  /** Bakes the next strip. Returns false when there is nothing left to do. */
  advance(): boolean {
    const job = this.jobs.find((j) => !j.done);
    if (!job) return false;
    const { bands } = job.spec;
    this.strip(job, Math.floor(job.step / bands), job.step % bands);
    job.step++;
    job.done = job.step === 6 * bands;
    return true;
  }

  finishPreview(): void {
    while (!this.jobs[0]!.done) this.advance();
  }

  /** Sets the system that the leg leads to. Bakes the end of the leg again if it was begun. */
  headFor(place: SkyPlace): void {
    const job = this.jobs[2]!;
    job.look = placeLook(place, this.pieces);
    job.step = 0;
    job.done = false;
  }

  /** Start over, for a lost context. */
  restart(): void {
    for (const job of this.jobs) {
      job.step = 0;
      job.done = false;
    }
  }

  private strip(job: Job, face: number, band: number): void {
    const { renderer } = this.ctx;
    const { bake, copy, quad, scratch } = this;
    const { size, steps, octaves, bands } = job.spec;
    const before = renderer.getRenderTarget();
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;

    const u = bake.uniforms;
    (u.uFace!.value as Matrix3).fromArray([...FACES[face]!]);
    galacticPosition(job.radiusLy, job.lateral, u.uShip!.value as Vector3);
    skyGain(job.radiusLy, u.uGain!.value as Vector2);
    cloudStrength(job.radiusLy, u.uClouds!.value as Vector2);
    const slots = pieceUniforms(job.look.pieces);
    u.uPieceAt!.value = slots.at;
    u.uPieceLook!.value = slots.look;
    u.uMood!.value = job.look.mood;
    u.uHeroAt!.value = job.look.heroAt;
    u.uHeroLook!.value = job.look.heroLook;
    u.uHeroStars!.value = job.look.heroStars;
    if (bake.defines!.HALF_STEPS !== steps / 2 || bake.defines!.CLOUD_OCTAVES !== octaves) {
      bake.defines!.HALF_STEPS = steps / 2;
      bake.defines!.CLOUD_OCTAVES = octaves;
      bake.needsUpdate = true;
    }
    const height = size / bands;
    scratch.viewport.set(0, 0, size, size);
    scratch.scissor.set(0, band * height, size, height);
    scratch.scissorTest = true;
    quad.material = bake;
    renderer.setRenderTarget(scratch);
    renderer.render(quad, this.camera);

    if (band === bands - 1) {
      quad.material = copy;
      [job.maps.light, job.maps.gas].forEach((cube, i) => {
        copy.uniforms.uSource!.value = scratch.textures[i];
        // The smaller levels are made once, after the last face.
        cube.texture.generateMipmaps = face === FACES.length - 1;
        renderer.setRenderTarget(cube, face);
        renderer.render(quad, this.camera);
      });
    }
    renderer.setRenderTarget(before);
    renderer.autoClear = autoClear;
  }

  dispose(): void {
    for (const { maps } of this.jobs) {
      maps.light.dispose();
      maps.gas.dispose();
    }
    this.scratch.dispose();
    this.bake.dispose();
    this.copy.dispose();
    this.quad.geometry.dispose();
  }
}

function cloudStrength(radiusLy: number, out: Vector2): void {
  const table = TUNING.clouds;
  const last = table[table.length - 1]!;
  let [, h, o] = radiusLy <= table[0]![0] ? table[0]! : last;
  for (let i = 1; i < table.length; i++) {
    const [r0, h0, o0] = table[i - 1]!;
    const [r1, h1, o1] = table[i]!;
    if (radiusLy < r0 || radiusLy > r1) continue;
    const t = (radiusLy - r0) / (r1 - r0);
    h = h0 + (h1 - h0) * t;
    o = o0 + (o1 - o0) * t;
  }
  out.set(h, o);
}
