#include <common>
#include <noise>
uniform float uTime;
uniform float uLight; // 0 to 1
uniform float uGain;
uniform vec3 uColor;
in vec2 vAt;
out vec4 outColor;

void main() {
#ifdef SPOT
  float r2 = dot(vAt, vAt);
  if (r2 > 1.0) discard;
  float flicker = 0.85 + 0.3 * valueNoise(vec3(vAt * 3.0, uTime * 11.0));
  float light = (exp(-28.0 * r2) * 2.2 + exp(-6.0 * r2) * 0.55) * (1.0 - r2) * flicker;
#else
  float across = exp(-4.5 * vAt.y * vAt.y) * (1.0 - vAt.y * vAt.y);
  // The current runs along it.
  float run = pow(0.5 + 0.5 * sin(vAt.x * 34.0 - uTime * 30.0), 4.0);
  float light = across * (0.55 + 0.7 * run);
#ifdef FIELD
  // Faint where it leaves the ship, and brighter where the gas falls on the star.
  light *= smoothstep(0.0, 0.12, vAt.x) * (0.45 + 0.9 * vAt.x * vAt.x);
#endif
#endif
#ifdef LINE
  // A bright core in a dark rim.
  float ends = 1.0 + 0.8 * pow(abs(2.0 * vAt.x - 1.0), 6.0);
  float core = exp(-14.0 * vAt.y * vAt.y) * (0.6 + 0.6 * run) * smoothstep(0.0, 0.04, vAt.x);
  float rim = smoothstep(1.0, 0.7, abs(vAt.y)) * smoothstep(0.0, 0.04, vAt.x);
  outColor = vec4(uColor * core * ends * (0.4 + uLight) * uGain, 0.85 * rim) * min(1.0, uLight * 5.0);
#else
  outColor = vec4(uColor * light * uLight * uGain, 0.0);
#endif
}
