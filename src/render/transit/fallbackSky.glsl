// Stand-in sky: soft palette clouds and a few stars. The painted backdrop replaces it.
uniform vec3 uStops[5];
uniform vec3 uAccent[5];
uniform float uDensity;
uniform float uSeed;
in vec2 vWorld;
out vec4 outColor;

#include <noise>
#include <palette>

void main() {
  vec2 p = vWorld / 140.0 + uSeed;
  float cloud = 0.5 + 0.5 * fbm(vec3(p, 1.0), 5);
  float ribbon = 0.5 + 0.5 * fbm(vec3(p * vec2(1.6, 0.8) + cloud * 1.5, 7.0), 4);
  float t = mix(0.06, 0.62, smoothstep(0.35, 0.95, cloud * 0.6 + ribbon * 0.5) * uDensity);
  vec3 c = samplePalette(uStops, t) * 0.3;
  c = mix(c, samplePalette(uAccent, t + 0.1) * 0.3, smoothstep(0.5, 0.9, ribbon) * 0.4);
  vec2 cell = floor(vWorld / 3.0);
  float h = hash21(cell + uSeed);
  vec2 d = fract(vWorld / 3.0) - 0.5 - 0.35 * vec2(hash21(cell + 3.1) - 0.5, hash21(cell + 7.7) - 0.5);
  c += step(0.86, h) * smoothstep(0.075, 0.0, length(d)) * pow(fract(h * 91.7), 4.0) * 3.0;
  outColor = vec4(c, 1.0);
}
