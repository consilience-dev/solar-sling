#include <common>
#include <noise>
uniform float uTime;
uniform float uStrength;
uniform float uGain;
in vec2 vAt;
out vec4 outColor;

void main() {
  float s = vAt.y;
  // Torn into threads that run away from the hull.
  float threads = valueNoise(vec3(vAt.x * 15.0, s * 1.6 - uTime * 7.0, uTime * 0.7));
  float torn = smoothstep(0.25 + 0.35 * s, 0.95, threads);
  float sides = smoothstep(1.0, 0.6, abs(vAt.x));
  float fade = smoothstep(0.0, 0.08, s) * pow(1.0 - s, 1.5);
  outColor = vec4(vec3(0.72, 1.0, 1.0) * (0.12 + 1.6 * torn) * sides * fade * uStrength * uGain, 1.0);
}
