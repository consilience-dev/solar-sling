#include <common>
#include <noise>
#include <palette>
// Painted backdrop for the shots only: ribbons of cloud over deep space, and stars.
uniform vec3 uStops[5];
uniform float uAspect;

float starLayer(vec2 p, float share, float size) {
  vec2 cell = floor(p);
  vec2 at = cell + 0.2 + 0.6 * hash22(cell);
  float h = hash21(cell + 5.1);
  float d = length(p - at);
  return step(1.0 - share, h) * exp(-d * d / (size * size)) * mix(0.3, 1.0, hash21(cell + 9.7));
}

void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
  vec2 q = domainWarp(p * vec2(0.9, 1.5) + 4.0, 0.55, 3);
  float cloud = fbm(q * 1.2, 5);
  float ribbon = ridgedFbm(q * 1.1 + 7.0, 4);
  float shape = smoothstep(0.25, 1.0, cloud);
  vec3 color = uStops[0] * 0.9 + samplePalette(uStops, 0.12 + 0.5 * shape) * (0.05 + 0.3 * shape * shape);
  color += samplePalette(uStops, 0.35 + 0.5 * ribbon) * 0.26 * ribbon * ribbon * shape;
  color += uStops[4] * 0.12 * smoothstep(0.62, 0.95, ribbon * cloud * 1.5);
  vec3 warm = mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.75, 0.5), hash21(floor(p * 60.0)));
  color += warm * (0.35 * starLayer(p * 60.0, 0.5, 0.05) + 2.4 * starLayer(p * 17.0, 0.2, 0.035));
  outColor = vec4(color, 1.0);
}
