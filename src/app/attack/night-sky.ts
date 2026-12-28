import noise from '@/render/celestial/study/noise.glsl?raw';
import night from '@/render/story/attack/night.glsl?raw';

/**
 * The planet's night side with its thin blue edge, and stars over it, as one still picture for another engine to put far
 * behind its set. It is drawn once, when the page loads, by the same shader that draws it behind the ships.
 */
export interface NightView {
  /** The angle of view up and down, in degrees. */
  fov: number;
  /** How far under the middle of the picture the planet's edge lies, as a share of the picture's height. */
  low: number;
  /** How the edge leans, in radians. */
  tilt: number;
}
/** Half the angle that the planet fills in the sky of this story. */
const PLANET = Math.asin(690 / Math.hypot(300, 900, 500));

export function nightSky(width: number, height: number, view: NightView): HTMLCanvasElement {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true })!;
  const program = gl.createProgram()!;
  const add = (kind: number, text: string) => {
    const s = gl.createShader(kind)!;
    gl.shaderSource(s, `#version 300 es\nprecision highp float; precision highp int;\n${text}`);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? '');
    gl.attachShader(program, s);
  };
  add(
    gl.VERTEX_SHADER,
    'void main() { gl_Position = vec4(vec2(gl_VertexID % 2, gl_VertexID / 2) * 4.0 - 1.0, 0.0, 1.0); }',
  );
  add(
    gl.FRAGMENT_SHADER,
    `uniform vec4 uNight; uniform vec2 uSize; uniform float uTan; out vec4 outColor;\n${noise}\n${night}
    float dice(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec3 d = normalize(vec3((gl_FragCoord.xy * 2.0 - uSize) / uSize.y * uTan, -1.0));
      vec2 at = gl_FragCoord.xy / uSize.y * 46.0, cell = floor(at), f = fract(at) - 0.2 - 0.6 * vec2(dice(cell), dice(cell + 7.0));
      float star = step(0.8, dice(cell + 3.0)) * pow(dice(cell + 5.0), 5.0) * smoothstep(0.045, 0.0, length(f));
      vec3 c = nightSide(d, vec3(star * 1.6));
      outColor = vec4(pow(c / (1.0 + 0.4 * c), vec3(1.0 / 2.2)), 1.0);
    }`,
  );
  gl.linkProgram(program);
  gl.useProgram(program);
  const tan = Math.tan((view.fov * Math.PI) / 360);
  // From the edge, straight down by the planet's own half angle: there is its middle.
  const down = Math.atan(view.low * 2 * tan) + PLANET;
  const at = (name: string) => gl.getUniformLocation(program, name);
  const [s, c] = [Math.sin(down), Math.cos(down)];
  gl.uniform4f(at('uNight'), s * Math.sin(view.tilt), -s * Math.cos(view.tilt), -c, PLANET);
  gl.uniform2f(at('uSize'), width, height);
  gl.uniform1f(at('uTan'), tan);
  gl.viewport(0, 0, width, height);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  return canvas;
}
