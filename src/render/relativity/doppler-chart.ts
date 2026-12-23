import {
  FloatType,
  GLSL3,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
} from 'three';
import type { RenderContext } from '../core/types';
import type { RGB } from '../luts/cmf';
import chartFrag from './doppler-chart.frag.glsl?raw';
import { RelativityReference } from './reference';
import { installRelativityLUTs, setRelativity } from './uniforms';

const TUNING = {
  /** Columns compared per row. */
  samples: 256,
  logD: [-4.4, 4.4] as const,
  /** Unit vector away from every axis, so a swapped or dropped component shows up. */
  dir: { x: 2 / 7, y: 3 / 7, z: -6 / 7 },
  chartBeta: 0.9,
  /** Errors are relative to the value, or to this for darker ones. */
  dimmest: 0.01,
};

type Row = (r: RelativityReference, D: number, d: { x: number; y: number; z: number }) => RGB;
const xyz = (v: { x: number; y: number; z: number }): RGB => [v.x, v.y, v.z];

/** The same rows as doppler-chart.frag.glsl, bottom to top. The first `COLOUR_ROWS` are colours. */
const ROWS: readonly Row[] = [
  (r, D) => r.relBlackbody(3500, D),
  (r, D) => r.relBlackbody(5800, D),
  (r, D) => r.relBlackbodyPoint(12000, D),
  (r, D) => r.relLine(656.3, D),
  (r, D) => r.relLine(500.7, D),
  (r, D) => r.relLine(1875, D),
  (r, D) => r.relLine(121.6, D),
  (r, D) => r.relShiftRGB([0.8, 0.3, 0.1], D),
  (r, D) => r.relSurface([0.8, 0.3, 0.1], 5800, D),
  (r, D) => r.relSurface([0.1, 0.3, 0.8], 3500, D),
  (r, _D, d) => xyz(r.relAberrate(d)),
  (r, _D, d) => xyz(r.relUnaberrate(d)),
  (r, _D, d) => [r.relDoppler(d), r.relDopplerApparent(d), 0],
];
const COLOUR_ROWS = 10;

function chartScene(ctx: RenderContext, width: number, height: number, rows: number): Scene {
  const mesh = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      glslVersion: GLSL3,
      depthTest: false,
      uniforms: {
        ...ctx.shared,
        uSize: { value: new Vector2(width, height) },
        uRows: { value: rows },
        uLogD: { value: new Vector2(...TUNING.logD) },
      },
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: ctx.glsl(chartFrag),
    }),
  );
  mesh.frustumCulled = false;
  return new Scene().add(mesh);
}

function setObserver(ctx: RenderContext, beta: number, exact: boolean): void {
  const { x, y, z } = TUNING.dir;
  setRelativity(ctx.shared, { x: x * beta, y: y * beta, z: z * beta }, { x: 0, y: 0, z: 0 }, exact);
}

/** Largest relative error of any chunk function on the GPU against `RelativityReference`. */
export function checkChunkMaths(ctx: RenderContext, beta: number, exact: boolean): number {
  const { renderer, shared } = ctx;
  const width = TUNING.samples;
  const height = ROWS.length;
  installRelativityLUTs(shared);
  setObserver(ctx, beta, exact);
  const target = new WebGLRenderTarget(width, height, { type: FloatType });
  renderer.setRenderTarget(target);
  renderer.render(chartScene(ctx, width, height, height), new OrthographicCamera());
  const data = new Float32Array(width * height * 4);
  renderer.readRenderTargetPixels(target, 0, 0, width, height, data);
  renderer.setRenderTarget(null);
  target.dispose();

  const reference = new RelativityReference(TUNING.dir, beta, shared.uRelBeam.value);
  const [lo, hi] = TUNING.logD;
  let worst = 0;
  ROWS.forEach((row, y) => {
    for (let x = 0; x < width; x++) {
      const t = (x + 0.5) / width;
      const s = Math.sin(2 * Math.PI * t);
      const d = { x: 0.6 * s, y: 0.8 * s, z: Math.cos(2 * Math.PI * t) };
      const want = row(reference, 2 ** (lo + (hi - lo) * t), d);
      const size = Math.max(TUNING.dimmest, ...want.map(Math.abs));
      want.forEach((v, c) => {
        const error = Math.abs(data[(y * width + x) * 4 + c]! - v) / size;
        // NaN must count as a failure.
        worst = error <= worst ? worst : Number.isNaN(error) ? Number.POSITIVE_INFINITY : error;
      });
    }
  });
  return worst;
}

/** The colour rows as a picture: what each kind of source looks like from D = 1/21 to D = 21. */
export function chartPicture(ctx: RenderContext, width: number, height: number): Scene {
  installRelativityLUTs(ctx.shared);
  setObserver(ctx, TUNING.chartBeta, false);
  return chartScene(ctx, width, height, COLOUR_ROWS);
}
