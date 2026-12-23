import { OrthographicCamera } from 'three';
import type { ShotContext, ShotDef } from '../shots/types';
import { chartPicture, checkChunkMaths } from './doppler-chart';
import { checkMarkers } from './markers';
import { createTestField } from './testfield';

const TUNING = {
  markerTolerancePx: 1.5,
  markerCount: 64,
  /** Relative. The GPU's texture filter has 8 fraction bits, which is most of this. */
  mathsTolerance: 0.01,
  restTolerance: 1,
};

const markers = (id: string, beta: number): ShotDef => ({
  id,
  expect: { minCoverage: 0.001, maxLuma: 0.1 },
  setup({ ctx, width, height, ui }) {
    const { found, worstPx } = checkMarkers(ctx, width, height, beta);
    ui.dataset.worstPx = worstPx.toFixed(3);
    if (found !== TUNING.markerCount) throw new Error(`only ${found} markers found`);
    if (!(worstPx <= TUNING.markerTolerancePx))
      throw new Error(`a marker is ${worstPx.toFixed(2)} px away from core/lorentz`);
  },
});

/** Draws the resting test field and returns the canvas bytes. */
function restFrame(shot: ShotContext, withoutChunk: boolean): Uint8Array {
  const { ctx, width, height, present } = shot;
  const field = createTestField(ctx, width, height, { beta: 0, withoutChunk });
  present(field.scene, field.camera, { exposure: field.exposure });
  field.dispose();
  const pixels = new Uint8Array(width * height * 4);
  const gl = ctx.renderer.getContext();
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  return pixels;
}

const shots: ShotDef[] = [
  markers('rel-markers-050', 0.5),
  markers('rel-markers-090', 0.9),
  markers('rel-markers-099', 0.99),
  {
    id: 'rel-rest-identity',
    expect: { minCoverage: 0.5 },
    setup(shot) {
      const plain = restFrame(shot, true);
      const chunk = restFrame(shot, false);
      const worst = plain.reduce((max, v, i) => Math.max(max, Math.abs(v - chunk[i]!)), 0);
      shot.ui.dataset.worstStep = String(worst);
      if (worst > TUNING.restTolerance)
        throw new Error(`the chunk changes a resting pixel by ${worst}/255`);
    },
  },
  {
    id: 'rel-doppler-chart',
    expect: { minCoverage: 0.2 },
    setup({ ctx, width, height, present, ui }) {
      // Not 0: at rest the chunk ignores D by design, and rel-rest-identity covers that.
      for (const beta of [0.5, 0.99, 0.995]) {
        for (const exact of [false, true]) {
          const worst = checkChunkMaths(ctx, beta, exact);
          ui.dataset[`beta${beta * 1000}${exact ? 'Exact' : ''}`] = worst.toExponential(2);
          if (!(worst <= TUNING.mathsTolerance))
            throw new Error(`GPU and reference differ by ${worst} at beta ${beta}, exact ${exact}`);
        }
      }
      present(chartPicture(ctx, width, height), new OrthographicCamera());
    },
  },
];
export default shots;
