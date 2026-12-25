import {
  GLSL3,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix3,
  Mesh,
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
import type { CruiseBackdrop, QualityTier, SkyPlace } from '@/contracts';
import { makeRng } from '@/core/prng';
import type { RenderContext } from '../../core/types';
import {
  galacticPosition,
  MAX_PIECES,
  PIECE_KIND,
  pieceUniforms,
  type SkyPiece,
  skyGain,
  skyPieces,
} from './galaxy';
import bakeFrag from './glsl/bake.frag.glsl?raw';
import brushChunk from './glsl/brush.glsl?raw';
import copyFrag from './glsl/copy.frag.glsl?raw';
import faceVert from './glsl/face.vert.glsl?raw';
import galaxyChunk from './glsl/galaxy.glsl?raw';
import heroChunk from './glsl/hero.glsl?raw';
import marchFrag from './glsl/march.frag.glsl?raw';
import { type PlaceLook, placeLook } from './place';

interface BakeSpec {
  size: number;
  light: number;
  steps: number;
  octaves: number;
  sumBands: number;
  bands: number;
}

/**
 * `size` is that of the gas, `light` that of the starlight, which is smooth and gets by with less. `sumBands` and
 * `bands`: the starlight of a face is summed in this many strips, then its gas is painted in that many, one strip per
 * frame, so that no frame does much work.
 */
export const BAKE_TIERS = {
  low: { size: 256, light: 256, steps: 24, octaves: 2, sumBands: 1, bands: 1 },
  medium: { size: 768, light: 384, steps: 24, octaves: 3, sumBands: 1, bands: 3 },
  high: { size: 1024, light: 512, steps: 40, octaves: 3, sumBands: 2, bands: 4 },
  ultra: { size: 1536, light: 768, steps: 40, octaves: 4, sumBands: 4, bands: 8 },
} satisfies Record<QualityTier, BakeSpec>;

/** A small quick version, drawn at once so the leg can start before the real one is ready. */
const PREVIEW = { size: 64, light: 64, steps: 24, octaves: 2, sumBands: 1, bands: 1 };

const TUNING = {
  /** Pixels around a face of summed starlight, so that a sample at its edge agrees with the next face. */
  border: 2,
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
  /** Fine threads in the painted clouds: how many, how bright against the gaps, and how much of all this there is. */
  THREAD_SCALE: '4.5',
  THREAD_GAIN: '3.0',
  THREADS: '0.85',
  /** How bright the strands of a star-forming cloud are. */
  PIECE_SILK: '2.7',
  CLUSTER_K: '0.52',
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

/** The two shaders, for one number of steps and octaves. Changing those of one material would compile it again. */
interface Passes {
  march: ShaderMaterial;
  bake: ShaderMaterial;
}

interface Job {
  maps: SkyMaps;
  spec: BakeSpec;
  radiusLy: number;
  lateral: number;
  look: PlaceLook;
  passes: Passes;
  step: number;
  done: boolean;
}

/** WebGL can draw to two textures at once, but three.js cannot do that for cube faces. */
const makePair = (size: number): WebGLRenderTarget =>
  new WebGLRenderTarget(size, size, {
    count: 2,
    format: RGBAFormat,
    type: HalfFloatType,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    depthBuffer: false,
  });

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
  private readonly sums: WebGLRenderTarget;
  private readonly passes: Passes[] = [];
  private readonly copy: ShaderMaterial;
  private readonly quad: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly camera = new OrthographicCamera();
  /** One with each shader of the sharp maps, for compiling them ahead. */
  readonly meshes: readonly Mesh[];

  constructor(
    private readonly ctx: RenderContext,
    backdrop: CruiseBackdrop,
    from?: SkyPlace,
  ) {
    const spec = BAKE_TIERS[ctx.quality.tier];
    const maps = ({ size, light }: BakeSpec): SkyMaps => ({
      light: makeCube(light),
      gas: makeCube(size),
    });
    this.preview = maps(PREVIEW);
    this.start = maps(spec);
    this.end = maps(spec);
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
    this.scratch = makePair(spec.size);
    this.sums = makePair(spec.light + 2 * TUNING.border);

    ctx.registerChunk('galaxy', galaxyChunk);
    ctx.registerChunk('skybrush', brushChunk);
    ctx.registerChunk('skyhero', heroChunk);
    const rng = makeRng(backdrop.seed).fork('sky');
    const spread = TUNING.seedSpread;
    const slots = pieceUniforms([]);
    const uSeed = {
      value: new Vector3(rng.range(0, spread), rng.range(0, spread), rng.range(0, spread)),
    };
    const pass = (fragmentShader: string, uniforms: ShaderMaterial['uniforms'], defines = {}) =>
      new ShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: faceVert,
        fragmentShader,
        uniforms: { uFace: { value: new Matrix3() }, uWide: { value: 1 }, ...uniforms },
        defines,
        depthTest: false,
        depthWrite: false,
        blending: NoBlending,
      });
    const model = { ...MODEL, PIECES: MAX_PIECES };
    const passesFor = ({ steps, octaves }: BakeSpec): Passes => {
      const defines = { ...model, HALF_STEPS: steps / 2, CLOUD_OCTAVES: octaves };
      const made = {
        march: pass(
          ctx.glsl(marchFrag),
          {
            uSeed,
            uShip: { value: new Vector3() },
            // The arms belong to the galaxy, not to the leg.
            uArmTurn: { value: 0.55 },
            uCentre: { value: new Vector2(1, 1) },
          },
          defines,
        ),
        bake: pass(
          ctx.glsl(bakeFrag),
          {
            uSeed,
            uStars: { value: this.sums.textures[0] },
            uDust: { value: this.sums.textures[1] },
            uSummed: { value: new Vector2() },
            uGain: { value: new Vector2() },
            uClouds: { value: new Vector2() },
            uPieceAt: { value: slots.at },
            uPieceLook: { value: slots.look },
            uMood: { value: new Vector3() },
            uHeroAt: { value: new Vector4() },
            uHeroLook: { value: new Vector4() },
            uHeroStars: { value: new Vector2() },
          },
          defines,
        ),
      };
      this.passes.push(made);
      return made;
    };
    const full = passesFor(spec);
    const isAlike = PREVIEW.steps === spec.steps && PREVIEW.octaves === spec.octaves;
    const quick = isAlike ? full : passesFor(PREVIEW);
    this.jobs = [
      { maps: this.preview, spec: PREVIEW, ...start, passes: quick, step: 0, done: false },
      { maps: this.start, spec, ...start, passes: full, step: 0, done: false },
      { maps: this.end, spec, ...end, passes: full, step: 0, done: false },
    ];
    this.copy = pass(copyFrag, { uSource: { value: null }, uShare: { value: new Vector2() } });
    this.quad = new Mesh(new PlaneGeometry(2, 2), full.bake);
    this.quad.frustumCulled = false;
    this.meshes = [full.march, full.bake, this.copy].map((m) => new Mesh(this.quad.geometry, m));
  }

  get startReady(): boolean {
    return this.jobs[1]!.done;
  }
  get endReady(): boolean {
    return this.jobs[2]!.done;
  }

  /** Bakes the next strip, of one end of the leg or of whatever comes next. Returns false when there was none left. */
  advance(part?: 'start' | 'end'): boolean {
    const job = part ? this.jobs[part === 'start' ? 1 : 2]! : this.jobs.find((j) => !j.done);
    if (!job || job.done) return false;
    const { sumBands, bands } = job.spec;
    const strips = sumBands + bands;
    const face = Math.floor(job.step / strips);
    const strip = job.step % strips;
    const { renderer } = this.ctx;
    const before = renderer.getRenderTarget();
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    if (strip < sumBands) this.sum(job, face, strip);
    else this.paint(job, face, strip - sumBands);
    if (strip === strips - 1) this.keep(job, face);
    renderer.setRenderTarget(before);
    renderer.autoClear = autoClear;
    job.step++;
    job.done = job.step === FACES.length * strips;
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

  /** Draws one of a target's strips. The preview fills only a corner of it. */
  private strip(
    material: ShaderMaterial,
    target: WebGLRenderTarget,
    [size, band, bands]: readonly [number, number, number],
  ): void {
    const height = size / bands;
    target.viewport.set(0, 0, size, size);
    target.scissor.set(0, band * height, size, height);
    target.scissorTest = true;
    this.quad.material = material;
    this.ctx.renderer.setRenderTarget(target);
    this.ctx.renderer.render(this.quad, this.camera);
  }

  /** The light of the galaxy's stars and the dust in front of it: most of the work. */
  private sum(job: Job, face: number, band: number): void {
    const { light, sumBands } = job.spec;
    const { march } = job.passes;
    const u = march.uniforms;
    const wide = light + 2 * TUNING.border;
    (u.uFace!.value as Matrix3).fromArray([...FACES[face]!]);
    u.uWide!.value = wide / light;
    galacticPosition(job.radiusLy, job.lateral, u.uShip!.value as Vector3);
    u.uCentre!.value = job.look.centre;
    this.strip(march, this.sums, [wide, band, sumBands]);
  }

  /** Everything that is painted over that: clouds, clusters, other galaxies, the subject of the place. */
  private paint(job: Job, face: number, band: number): void {
    const { size, light, bands } = job.spec;
    const { bake } = job.passes;
    const u = bake.uniforms;
    (u.uFace!.value as Matrix3).fromArray([...FACES[face]!]);
    const across = this.sums.width;
    (u.uSummed!.value as Vector2).set(light / size / across, TUNING.border / across);
    skyGain(job.radiusLy, u.uGain!.value as Vector2);
    cloudStrength(job.radiusLy, u.uClouds!.value as Vector2);
    const slots = pieceUniforms(
      // Other galaxies are drawn apart, finer than these maps are: ../deep.
      job.look.pieces.filter((p) => p.kind !== PIECE_KIND.spiral),
    );
    u.uPieceAt!.value = slots.at;
    u.uPieceLook!.value = slots.look;
    u.uMood!.value = job.look.mood;
    u.uHeroAt!.value = job.look.heroAt;
    u.uHeroLook!.value = job.look.heroLook;
    u.uHeroStars!.value = job.look.heroStars;
    this.strip(bake, this.scratch, [size, band, bands]);
  }

  /** Copies a finished face into the cubes. */
  private keep(job: Job, face: number): void {
    const { copy, quad, scratch } = this;
    const { renderer } = this.ctx;
    quad.material = copy;
    [job.maps.light, job.maps.gas].forEach((cube, i) => {
      copy.uniforms.uSource!.value = scratch.textures[i];
      (copy.uniforms.uShare!.value as Vector2).setScalar(
        job.spec.size / cube.width / scratch.width,
      );
      // The smaller levels are made once, after the last face.
      cube.texture.generateMipmaps = face === FACES.length - 1;
      renderer.setRenderTarget(cube, face);
      renderer.render(quad, this.camera);
    });
  }

  dispose(): void {
    for (const { maps } of this.jobs) {
      maps.light.dispose();
      maps.gas.dispose();
    }
    this.scratch.dispose();
    this.sums.dispose();
    for (const { march, bake } of this.passes) {
      march.dispose();
      bake.dispose();
    }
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
