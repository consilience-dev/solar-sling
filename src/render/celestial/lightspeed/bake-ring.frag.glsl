precision highp float;
precision highp int;
// The rainbow's dust, unrolled: once round the ring across, and outward upward. Both ways it repeats without a seam.
in vec2 vAt;
out vec4 outColor;
#include <study_noise>

const float TAU = 6.2831853;
const float DEEP = 8.0;

// The noise of study_noise, repeating after `turn` cells in z.
vec4 wrapped(vec3 x, float turn) {
  vec3 i = floor(x), w = fract(x);
  vec3 u = w * w * w * (w * (w * 6.0 - 15.0) + 10.0), du = 30.0 * w * w * (w * (w - 2.0) + 1.0);
  float lo = mod(i.z, turn), hi = mod(i.z + 1.0, turn);
  vec3 ga = hash3(vec3(i.xy, lo)), gb = hash3(vec3(i.xy + vec2(1, 0), lo)), gc = hash3(vec3(i.xy + vec2(0, 1), lo)), gd = hash3(vec3(i.xy + 1.0, lo));
  vec3 ge = hash3(vec3(i.xy, hi)), gf = hash3(vec3(i.xy + vec2(1, 0), hi)), gg = hash3(vec3(i.xy + vec2(0, 1), hi)), gh = hash3(vec3(i.xy + 1.0, hi));
  float va = dot(ga, w), vb = dot(gb, w - vec3(1, 0, 0)), vc = dot(gc, w - vec3(0, 1, 0)), vd = dot(gd, w - vec3(1, 1, 0));
  float ve = dot(ge, w - vec3(0, 0, 1)), vf = dot(gf, w - vec3(1, 0, 1)), vg = dot(gg, w - vec3(0, 1, 1)), vh = dot(gh, w - 1.0);
  float k4 = va - vb - vc + vd, k5 = va - vc - ve + vg, k6 = va - vb - ve + vf, k7 = -va + vb + vc - vd + ve - vf - vg + vh;
  float v = va + u.x * (vb - va) + u.y * (vc - va) + u.z * (ve - va) + u.x * u.y * k4 + u.y * u.z * k5 + u.z * u.x * k6 + u.x * u.y * u.z * k7;
  vec3 s = ga + u.x * (gb - ga) + u.y * (gc - ga) + u.z * (ge - ga) + u.x * u.y * (ga - gb - gc + gd) + u.y * u.z * (ga - gc - ge + gg) + u.z * u.x * (ga - gb - ge + gf) + u.x * u.y * u.z * (-ga + gb + gc - gd + ge - gf - gg + gh)
    + du * (vec3(vb, vc, ve) - va + u.yzx * vec3(k4, k5, k6) + u.zxy * vec3(k6, k4, k5) + u.yzx * u.zxy * k7);
  return vec4(s, v);
}
vec4 at(vec3 q, float k, float shift) { return wrapped(q * k + vec3(shift, shift, 0.0), DEEP * k); }

void main() {
  vec2 uv = 0.5 + 0.5 * vAt;
  vec3 q = vec3(3.2 * cos(uv.x * TAU), 3.2 * sin(uv.x * TAU), uv.y * DEEP);
  vec3 bent = q + 0.30 * at(q, 0.875, 0.0).xyz + 0.10 * at(q, 3.25, 0.0).xyz;
  float dust = 0.0, a = 0.5, w = 1.0, k = 1.75;
  for (int i = 0; i < 9; i++) {
    float v = max(1.0 - abs(at(bent, k, 5.3 * float(i)).w) * 1.9, 0.0);
    v *= v * w; w = clamp(v * 1.7, 0.0, 1.0);
    dust += a * v; a *= 0.52; k *= 2.0;
  }
  float heaps = 0.0;
  a = 0.5; k = 2.25;
  for (int i = 0; i < 8; i++) { heaps += a * at(bent, k, 7.0 + 11.7 * float(i)).w; a *= 0.52; k *= 2.0; }
  float uneven = smoothstep(-0.25, 0.35, at(q, 0.375, 5.0).w);
  float edge = at(q, 0.75, 3.0).w;
  outColor = vec4(dust / 1.1, 0.5 + 0.8 * heaps, uneven, 0.5 + 0.8 * edge);
}
