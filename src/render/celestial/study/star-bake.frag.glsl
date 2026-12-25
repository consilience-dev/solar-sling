precision highp float;
precision highp int;
// What changes slowly over a star, painted once for all sides of it: where its threads run, or how hot its regions are.
uniform int uSide;
uniform int uWhat;
uniform float uClock;
in vec2 vAt;
out vec4 outColor;
#include <study_noise>
#include <study_volume>
vec3 wayOf(vec2 a) {
  if (uSide == 0) return vec3(1.0, -a.y, -a.x);
  if (uSide == 1) return vec3(-1.0, -a.y, a.x);
  if (uSide == 2) return vec3(a.x, 1.0, a.y);
  if (uSide == 3) return vec3(a.x, -1.0, -a.y);
  if (uSide == 4) return vec3(a.x, -a.y, 1.0);
  return vec3(-a.x, -a.y, -1.0);
}
void main() {
  vec3 p = normalize(wayOf(vAt));
  if (uWhat == 0) {
    // The magnetic field: its slope, across which the threads run, and its strength.
    vec4 a = grad(p * 4.3 + 3.0 + uClock * 0.012), b = grad(p * 13.0 + 9.0 + uClock * 0.03);
    vec4 fine = grad(p * 37.0 + 1.0);
    vec3 g = a.xyz + 0.8 * b.xyz + 0.4 * fine.xyz;
    vec3 t = normalize(cross(p, g) + 0.16 * (g - p * dot(g, p)));
    outColor = vec4(t * 0.5 + 0.5, (a.w + 0.35 * b.w + 0.1 * fine.w) * 0.4 + 0.5);
    return;
  }
  float big = 0.5 * n1(p * 3.1 + 20.0 + uClock * 0.02) + 0.52 * fbm(p * 6.3 + 52.3 + uClock * 0.05, 4) + 0.1 * n1(p * 24.0);
  float ribbon = 0.5 * n1(p * 2.9 + 40.0) + 0.52 * fbm(p * 5.9 + 92.9 + uClock * 0.02, 4);
  float gate = smoothstep(-0.1, 0.2, n1(p * 1.7 + 8.0));
  float net = 1.0 - smoothstep(0.0, 0.16, abs(fbm(p * 9.0 + 4.0 + uClock * 0.04, 3)));
  // Only a narrow band of the ribbons is ever seen, so they are kept finely.
  outColor = vec4(big * 0.7 + 0.5, clamp(ribbon, -0.4, 0.4) * 1.25 + 0.5, gate, net);
}
