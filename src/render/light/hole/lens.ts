import {
  AdditiveBlending,
  DataTexture,
  FloatType,
  GLSL3,
  type IUniform,
  NearestFilter,
  Points,
  RGBAFormat,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { RenderContext } from '../../core/types';
import lensChunk from './glsl/lens.glsl?raw';
import { COLUMNS, darkAngle, depthShift, fillTable, TABLE_SIZE } from './light-paths';

/**
 * Places in the relativity chunk where the hole comes in. The chunk goes between the sky at rest and what the crew sees.
 * With a hole there is a stop between the two: the sky for someone who hangs still beside it.
 */
const SEAMS: readonly (readonly [from: string, to: string])[] = [
  [
    'vec3 relAberrate(highp vec3 dRest) {',
    'vec3 relAberrate(highp vec3 dRest) {\n  dRest = lensSeen(dRest);',
  ],
  [
    'float relDoppler(highp vec3 dRest) {',
    'float relDoppler(highp vec3 dRest) {\n  dRest = lensSeen(dRest);',
  ],
  [
    'return relBoostDir(dApparent, -uRelBeta);',
    'return lensSource(relBoostDir(dApparent, -uRelBeta));',
  ],
  ['if (uRelBeta == 0.0) return dApparent;', 'if (uRelBeta == 0.0) return lensSource(dApparent);'],
  ['if (uRelBeta == 0.0) return 1.0;', 'if (uRelBeta == 0.0) return uLensBlue;'],
  ['return uRelGamma * (1.0', 'return uLensBlue * uRelGamma * (1.0'],
  ['return 1.0 / (uRelGamma', 'return uLensBlue / (uRelGamma'],
  ['* pow(D, -2.0 * uRelBeam)', '* lensGain * pow(D, -2.0 * uRelBeam)'],
];
const START = 'uniform highp vec3 uRelBetaDir;';

/** A shader with the relativity chunk in it, for a sky behind a black hole. */
export function bentSource(source: string): string {
  if (!source.includes(START)) return source;
  let bent = source.replace(START, `${lensChunk}\n${START}`);
  for (const [from, to] of SEAMS) {
    if (!bent.includes(from)) throw new Error(`the relativity chunk no longer has '${from}'`);
    bent = bent.replaceAll(from, to);
  }
  return bent;
}

/** Bends the sky that is made with its context round a black hole at rest among the stars. */
export class Lens {
  private readonly table = new Float32Array(TABLE_SIZE);
  private readonly paths = new DataTexture(this.table, COLUMNS, 2, RGBAFormat, FloatType);
  /** For any shader that needs to know where the hole is. */
  readonly uniforms = {
    uLensPaths: { value: this.paths } as IUniform<DataTexture>,
    uLensAt: { value: new Vector3(0, 0, -1) },
    uLensDark: { value: 0 },
    uLensBlue: { value: 1 },
    uLensSecond: { value: 0 },
  };

  constructor() {
    this.paths.minFilter = NearestFilter;
    this.paths.magFilter = NearestFilter;
  }

  /** For layers of the sky, and for nothing nearer than the hole. */
  context(ctx: RenderContext): RenderContext {
    return {
      ...ctx,
      shared: { ...ctx.shared, ...this.uniforms } as RenderContext['shared'],
      glsl: (source) => bentSource(ctx.glsl(source)),
    };
  }

  /** `r`: from the eye to the middle of the hole, horizon radii. `toHole` is a unit vector. */
  update(r: number, toHole: Vector3): void {
    fillTable(r, this.table);
    this.paths.needsUpdate = true;
    this.uniforms.uLensAt.value.copy(toHole);
    this.uniforms.uLensDark.value = darkAngle(r);
    this.uniforms.uLensBlue.value = depthShift(r);
  }

  /** The second picture of each star, on the other side of the hole. `stars` was made with this lens's context. */
  secondStars(stars: Points): Points {
    const first = stars.material as ShaderMaterial;
    // Not a clone, which would try to copy the sky's own pictures too.
    const material = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: first.vertexShader,
      fragmentShader: first.fragmentShader,
      uniforms: { ...first.uniforms, uLensSecond: { value: 1 } },
      defines: first.defines,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const second = new Points(stars.geometry, material);
    second.frustumCulled = false;
    second.renderOrder = stars.renderOrder;
    return second;
  }

  dispose(): void {
    this.paths.dispose();
  }
}
