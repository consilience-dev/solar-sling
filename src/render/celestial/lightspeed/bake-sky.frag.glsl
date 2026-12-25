precision highp float;
precision highp int;
// One face of a cube with the clouds of the light-speed sky, painted once: the gas in two parts, and the far veil.
uniform int uFace;
in vec2 vAt;
out vec4 outColor;
#include <study_noise>

vec3 facing(vec2 p) {
  if (uFace == 0) return vec3(1.0, -p.y, -p.x);
  if (uFace == 1) return vec3(-1.0, -p.y, p.x);
  if (uFace == 2) return vec3(p.x, 1.0, p.y);
  if (uFace == 3) return vec3(p.x, -1.0, -p.y);
  if (uFace == 4) return vec3(p.x, -p.y, 1.0);
  return vec3(-p.x, -p.y, -1.0);
}

void main() {
  vec3 d = normalize(facing(vAt));
  vec3 w = d * 2.3 + 0.40 * grad(d * 1.9 + 3.0).xyz + 0.13 * grad(d * 6.0).xyz + 0.05 * grad(d * 17.0).xyz;
  float gas = pow(max(fbm(w * 1.7 + 2.0, 10) * 1.25 + 0.38, 0.0), 2.0) * 1.9;
  float hole = smoothstep(-0.05, 0.22, fbm(w * 1.3 + 31.0, 8) + 0.12);
  // Long threads, and between them finer ones that follow the same bends.
  float silk = ridge(w * 1.8 + 9.0, 9), fine = ridge(w * 5.2 + 0.35 * d.zxy + 15.0, 6);
  silk = 0.62 * silk + 0.55 * fine * (0.35 + silk);
  float veil = ridge(d * 2.4 + 0.5 * grad(d * 2.0).xyz + 4.0, 8);
  veil *= veil * smoothstep(-0.35, 0.4, n1(d * 1.6 + 2.0));
  // Roots, because eight bits are few for the dark. The shader squares them.
  outColor = sqrt(vec4(hole * gas * (0.16 + 1.35 * silk), hole * gas * gas * (0.06 + 1.05 * silk), veil, 1.0) / vec4(3.0, 3.0, 1.5, 1.0));
}
