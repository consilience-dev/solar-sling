#include <common>
#include <noise>
uniform vec3 uPale;
uniform vec3 uBrown;
in vec2 vPlace;
in vec3 vWorld;
out vec4 outColor;

void main() {
  float x = vPlace.x;
  // Wide soft grooves that differ only a little. They run round the planet, so along the sheet nothing changes fast.
  float grooves = valueNoise(vec3(x * 7.0, vPlace.y * LONG * 0.12, 3.0));
  float fine = valueNoise(vec3(x * 34.0, vPlace.y * LONG * 0.2, 9.0));
  float body = 0.72 + 0.3 * (grooves - 0.5) + 0.12 * (fine - 0.5);
  // The gap that every ring has, near its outer side.
  body *= 1.0 - 0.75 * smoothstep(0.05, 0.03, abs(x - 0.55));
  float wide = fwidth(x) + 1e-4;
  float edge = smoothstep(0.0, 2.0 * wide + 0.012, 1.0 - abs(x));
  float ends = smoothstep(0.0, ENDS, vPlace.y) * smoothstep(1.0, 1.0 - ENDS, vPlace.y);
  float far = smoothstep(NEAR.x, NEAR.y, distance(cameraPosition, vWorld));
  vec3 color = mix(uBrown, uPale, smoothstep(0.25, 0.8, grooves * 0.7 + fine * 0.3));
  outColor = vec4(color, saturate1(body * COVER) * edge * ends * far);
}
