precision highp float;
precision highp int;
// The threads of a star, painted once for all sides: fine grain smeared along the field. The window of the smear runs along
// a thread, and so the gas seems to flow. That window is a constant and a wave, so three sums are enough to show every
// moment of it: the still one, and those under the cosine and the sine. In w other threads, half as wide again
// and still, for the fine lines that are drawn between them.
uniform int uSide;
uniform float uGrains;    // cells of the grain in a radius, at this level of detail
uniform float uStride;    // radii
uniform float uTexel;     // one of its pixels, of a side from -1 to 1
uniform samplerCube uWays0;
uniform highp sampler3D uGrain;
in vec2 vAt;
out vec4 outColor;
#include <study_noise>
#include <study_volume>
#include <star_shared>
void main() {
  vec4 sum = vec4(0.0);
  float all = 0.0;
  // Where two streams part, neighbours have nothing in common, which would look like sand: a pixel is the mean of a few.
  for (int k = 0; k < SAMPLES; k++) {
  vec3 p = normalize(wayOf(vAt + (fract(vec2(0.245, 0.43) + float(k) * vec2(0.7549, 0.5698)) - 0.5) * 1.5 * uTexel, uSide));
  for (int side = -1; side <= 1; side += 2) {
    vec3 q = p, t = vec3(0.0);
    for (int i = 0; i < REACH; i++) {
      if (i % 3 == 0) t = normalize(texture(uWays0, q).xyz * 2.0 - 1.0);
      q = normalize(q + float(side) * t * uStride);
      float along = float(side) * (float(i) + 1.0) / float(REACH);
      float w = 1.0 - abs(along) * 0.92;
      float grain = grainT(q * uGrains, 0.0).x, other = grainT(q.yzx * uGrains * 0.66 + 9.0, 0.0).x;
      sum += w * vec4(grain * vec3(1.0, cos(along * 5.0), sin(along * 5.0)), other);
      all += w;
    }
  }
  }
  outColor = clamp(sum / all * GAIN + 0.5, 0.0, 1.0);
}
