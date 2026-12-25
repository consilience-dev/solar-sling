import type { WebGLRenderer } from 'three';

/**
 * What kind of graphics chip draws the game, where that changes how it is best asked to. It never changes the look.
 * To tune for another one: add a row to `KINDS` with what its name says and what is true of it. The first that fits wins.
 */
export interface Platform {
  readonly id: 'apple' | 'other';
  /**
   * The chip draws in tiles, and carries a whole picture in and out of its own memory for every pass. It is told what it
   * need not fetch, because all of it is drawn over, and what it need not keep.
   */
  readonly hasTiles: boolean;
}

const KINDS: readonly (Platform & { name: RegExp })[] = [
  // Chrome says "ANGLE (Apple, ANGLE Metal Renderer: Apple M5, …)", Safari "Apple GPU".
  { id: 'apple', name: /apple (?:gpu|m\d)/i, hasTiles: true },
];
const OTHER: Platform = { id: 'other', hasTiles: false };

export function platformFor(gpu: string): Platform {
  return KINDS.find(({ name }) => name.test(gpu)) ?? OTHER;
}

export function gpuName(gl: WebGL2RenderingContext): string {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}

const known = new WeakMap<object, Platform>();

export function platformOf(renderer: WebGLRenderer): Platform {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  let found = known.get(gl);
  if (!found) {
    found = platformFor(gpuName(gl));
    known.set(gl, found);
  }
  return found;
}
