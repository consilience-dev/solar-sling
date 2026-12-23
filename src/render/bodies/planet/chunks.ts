import type { RenderContext } from '../../core/types';
import classes from './shaders/classes.glsl?raw';
import light from './shaders/light.glsl?raw';
import noise from './shaders/noise.glsl?raw';
import ringDensity from './shaders/ringDensity.glsl?raw';

/** Rest-frame stand-in with the signatures of 05-relativity-spec §4, used until <relativity> exists. */
const REST_FRAME = `
uniform vec3 uRelCamPos;
uniform float uRelBeta;
vec3 relWorldPosition(vec3 worldPos) { return worldPos; }
float relDoppler(vec3 dRest) { return 1.0; }
vec3 relSurface(vec3 rgb, float lightTempK, float D) { return rgb; }
`;

function hasRelativity(ctx: RenderContext): boolean {
  try {
    ctx.glsl('#include <relativity>');
    return true;
  } catch (e) {
    if (e instanceof Error && e.message.includes('Unknown GLSL chunk <relativity>')) return false;
    throw e;
  }
}

/** Resolves a planet shader's includes, registering this folder's chunks on the way. */
export function planetGlsl(ctx: RenderContext, source: string): string {
  ctx.registerChunk('planet_light', light);
  ctx.registerChunk('planet_noise', noise);
  ctx.registerChunk('planet_ring_density', ringDensity);
  ctx.registerChunk('planet_classes', classes);
  return ctx.glsl(
    hasRelativity(ctx) ? source : source.replace('#include <relativity>', () => REST_FRAME),
  );
}
