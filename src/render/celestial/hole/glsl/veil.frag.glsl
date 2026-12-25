precision highp float;
precision highp int;
// Paints one side of the cube of the study's sky: colour, and in alpha where the small stars crowd.
uniform mat3 uFace;
in vec2 vAt;
out vec4 outColor;
#include <study_noise>
void main() {
  vec3 d = normalize(uFace * vec3(vAt, 1.0));
  vec3 sky = vec3(0.006, 0.010, 0.030);
  float veil = ridge(d * 2.6 + 0.5 * grad(d * 3.0).xyz + 4.0, 8) * smoothstep(-0.25, 0.4, n1(d * 1.5 + 2.0));
  sky += veil * veil * mix(vec3(0.02, 0.10, 0.22), vec3(0.24, 0.04, 0.12), smoothstep(-0.3, 0.3, n1(d * 2.0 + 9.0)));
  outColor = vec4(sky, smoothstep(-0.3, 0.5, n1(d * 3.0)));
}
