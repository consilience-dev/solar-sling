// A knot of the elastic field in the gas: a bright grip in the middle, and gas that winds into it.
#include <common>
#include <noise>
uniform float uTime;
uniform float uLight;
uniform float uAge;
in vec2 vAt;
out vec4 outColor;

void main() {
  float r = length(vAt);
  if (r > 1.0) discard;
  float turn = atan(vAt.y, vAt.x);
  // Three arms, wound tighter toward the middle, that run inward.
  float wind = turn * 3.0 + 7.0 * log(r + 0.08) + uAge * 7.0;
  float torn = valueNoise(vec3(vAt * 4.0, uTime * 0.8));
  float arms = pow(0.5 + 0.5 * cos(wind + 2.0 * torn), 3.0) * smoothstep(1.0, 0.35, r) * smoothstep(0.05, 0.2, r);
  float core = exp(-r * r * 130.0) * 2.6 + exp(-r * r * 18.0) * 0.45;
  float shell = 0.6 * smoothstep(0.03, 0.0, abs(r - 0.2 - 0.02 * sin(uTime * 9.0)));
  vec3 pale = vec3(0.72, 1.0, 1.0);
  outColor = vec4((pale * (core + shell) + vec3(0.35, 0.8, 1.0) * arms * (0.4 + 0.8 * torn)) * uLight, 1.0);
}
