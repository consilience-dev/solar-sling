import { type CruiseState, DEFAULT_BALANCE, type ShipStats } from '@/contracts';
import { cruise as sim } from '@/sim';
import type { RenderContext } from '../../core/types';
import { defaultPostParams } from '../../post/params';
import restStub from '../../relativity/rest-stub.glsl?raw';
import type { ShotContext, ShotDef } from '../../shots/types';
import { createCruiseView } from '../view';

/** The shared stand-in, plus the uniforms that Cruise shaders read directly. */
const STUB = `uniform highp vec3 uRelCamPos;
uniform highp float uRelBeam;
uniform highp float uRelBeta;
uniform highp vec3 uRelBetaDir;
const highp float REL_MIN_CHROMA = 0.02;
${restStub}
highp vec4 relBlackbodyTexel(highp float tempK) { return vec4(relBlackbody(tempK, 1.0), 0.0); }`;

const SETTLE_FRAMES = 60;

/** Draws the whole Cruise scene at rest and returns the canvas bytes. */
async function restFrame(shot: ShotContext, withoutChunk: boolean): Promise<Uint8Array> {
  const { ctx, width, height, present } = shot;
  const plain: RenderContext = {
    ...ctx,
    glsl: (source) => ctx.glsl(source.replace('#include <relativity>', () => STUB)),
  };
  const view = createCruiseView({
    ctx: withoutChunk ? plain : ctx,
    post: defaultPostParams(),
    modeBlend: 1,
    aspect: width / height,
  });
  const stats = { maxHull: 3, pickupRadius: 3 } as ShipStats;
  const start = { bearing: 0, w: 0, targetNode: 2 };
  const res = { ...DEFAULT_BALANCE.run.start };
  const s: CruiseState = sim.create(sim.fxFork, start, stats, res, DEFAULT_BALANCE);
  s.z = 1100;
  // The sim never lets the ship stop, so set rest by hand.
  s.w = 0;
  await view.load(s.leg);
  const frame = { alpha: 1, dt: 0, time: 1 };
  // Skies may be baked a piece per frame, so give them time to finish.
  for (let i = 0; i < SETTLE_FRAMES; i++) view.update(s, s, frame, []);
  // Layers draw their skies and clouds offscreen here.
  view.prepare?.(frame);
  present(view.scene, view.camera, { exposure: 1.5 });
  view.dispose();
  const pixels = new Uint8Array(width * height * 4);
  const gl = ctx.renderer.getContext();
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  return pixels;
}

/** Of 255. The compiler rounds the two shaders differently in places, by less than one step. */
const TOLERANCE = 1;

const shot: ShotDef = {
  id: 'scene-cruise-rest-identity',
  expect: { minCoverage: 0.6 },
  async setup(context) {
    const plain = await restFrame(context, true);
    const chunk = await restFrame(context, false);
    const worst = plain.reduce((max, v, i) => Math.max(max, Math.abs(v - chunk[i]!)), 0);
    context.ui.dataset.worstStep = String(worst);
    if (worst > TOLERANCE) throw new Error(`relativity changes a resting pixel by ${worst}/255`);
  },
};
export default shot;
