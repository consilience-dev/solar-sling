// The gas that a knot has slowed. The stream runs up against it from behind, glows there, and is drawn out round it.
#include <common>
#include <noise>
uniform float uAge;
uniform float uLight; // how much it was slowed, 0 to 1, and less as it cools
in vec2 vAt;
out vec4 outColor;

void main() {
  float r = length(vAt);
  if (r > 1.0) discard;
  // The front where the stream piles up is a bow, open the way that the gas goes.
  float bow = vAt.x + 0.45 - 0.9 * vAt.y * vAt.y;
  float front = exp(-60.0 * bow * bow) * exp(-3.0 * vAt.y * vAt.y);
  float inside = smoothstep(-0.02, 0.12, bow);
  float threads = snoise(vec3(vAt.x * 1.6 - uAge * 1.8, vAt.y * 7.0, uAge * 0.4));
  float drawn = inside * exp(-2.2 * max(0.0, bow)) * (0.45 + 0.55 * threads * threads + 0.25 * threads);
  float edge = smoothstep(1.0, 0.55, r);
  vec3 color = mix(vec3(1.0, 0.32, 0.12), vec3(1.0, 0.85, 0.6), front);
  outColor = vec4(color * (2.6 * front + 1.4 * drawn * exp(-5.0 * vAt.y * vAt.y)) * edge * uLight, 1.0);
}
