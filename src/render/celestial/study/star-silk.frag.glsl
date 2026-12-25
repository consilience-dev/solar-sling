precision highp float;
precision highp int;
// The threads of a star, painted once for all sides: fine grain smeared along the field. The window of the smear runs along
// a thread, and so the gas seems to flow. That window is a constant and a wave, so three sums are enough to show every
// moment of it: the still one, and those under the cosine and the sine. In w a grain twice as fine, still.
uniform int uSide;
uniform float uGrains;    // cells of the grain in a radius, at this level of detail
uniform float uStride;    // radii
uniform samplerCube uWays0;
uniform highp sampler3D uGrain;
in vec2 vAt;
out vec4 outColor;
#include <study_noise>
#include <study_volume>
#include <star_shared>
void main() {
  vec3 p = normalize(wayOf(vAt, uSide));
  vec4 sum = vec4(0.0);
  float all = 0.0;
  for (int side = -1; side <= 1; side += 2) {
    vec3 q = p, t = vec3(0.0);
    for (int i = 0; i < REACH; i++) {
      if (i % 4 == 0) t = normalize(texture(uWays0, q).xyz * 2.0 - 1.0);
      q = normalize(q + float(side) * t * uStride);
      float along = float(side) * (float(i) + 1.0) / float(REACH);
      float w = 1.0 - abs(along) * 0.92;
      vec2 grain = grainT(q * uGrains, 0.0);
      sum += w * vec4(grain.x * vec3(1.0, cos(along * 5.0), sin(along * 5.0)), grain.y);
      all += w;
    }
  }
  outColor = clamp(sum / all * 1.1 + 0.5, 0.0, 1.0);
}
