#include <common>
uniform vec3 uColor;
uniform float uGlare; // 0 to 1, even steps of magnitude
uniform float uReach;
uniform float uPainted; // 1 with the rays and the veil that a lens or an eye adds, 0 for the point alone
uniform float uBar;   // half the length of the galaxy's band, as a tangent, 0 where it is a point
in vec2 vAt;
out vec4 outColor;

void main() {
  // Distance to the bar, or to the point.
  vec2 q = vec2(max(abs(vAt.x) - uBar, 0.0), max(abs(vAt.y) - BAR_THICK * uBar, 0.0));
  float r = length(q);
  float core = CORE.x + CORE.y * uGlare * uGlare;
  float disc = exp(-r * r / (core * core));
  float halo = 1.0 / (1.0 + pow(r / (core * HALO_WIDE), 2.0));
  // Rays of uneven length, as in an eye that looks into a strong light.
  float turn = atan(vAt.y, vAt.x);
  float far = r / uReach;
  float a = pow(0.5 + 0.5 * sin(turn * 11.0 + 2.1 * sin(turn * 3.0 + 0.4)), 26.0) * exp(-far / (0.13 + 0.07 * sin(turn * 5.0 + 1.0)));
  float b = pow(0.5 + 0.5 * sin(turn * 23.0 + 2.7 * sin(turn * 5.0)), 18.0) * exp(-far / (0.08 + 0.04 * sin(turn * 7.0)));
  float ray = (1.5 * a + b) * smoothstep(0.35, 0.9, uGlare);
  float veil = exp(-far * 7.0);
  float rim = 1.0 - smoothstep(0.55, 1.0, length(vAt) / uReach);
  float power = uGlare * uGlare;
  vec3 deep = pow(uColor, vec3(1.5));
  vec3 light = mix(uColor, vec3(1.0), 0.65 * smoothstep(0.62, 0.8, uGlare)) * disc * (1.5 + LIGHT.x * power);
  light += deep * (LIGHT.y * halo * power + uPainted * (LIGHT.z * ray + LIGHT.w * veil) * power);
  outColor = vec4(light * rim * smoothstep(0.0, 0.08, uGlare), 0.0);
}
