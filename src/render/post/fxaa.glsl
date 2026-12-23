// Runs at world resolution, before upscaling, on display-referred values. Only for tiers without MSAA.
uniform sampler2D tWorld;
uniform vec2 uWorldTexel;
in vec2 vUv;
out vec4 outColor;

#include <common>

vec3 world(vec2 uv) { return textureLod(tWorld, uv, 0.0).rgb; }

const float FXAA_REDUCE_MIN = 1.0 / 128.0;
const float FXAA_REDUCE_MUL = 1.0 / 8.0;
const float FXAA_SPAN = 8.0;

/** Compact FXAA: blur along the local edge direction, fall back to a shorter blur when it overshoots. */
vec3 fxaa(vec2 uv) {
  vec3 m = world(uv);
  float lm = luminance3(m);
  float nw = luminance3(world(uv + vec2(-1.0, 1.0) * uWorldTexel));
  float ne = luminance3(world(uv + vec2(1.0, 1.0) * uWorldTexel));
  float sw = luminance3(world(uv + vec2(-1.0, -1.0) * uWorldTexel));
  float se = luminance3(world(uv + vec2(1.0, -1.0) * uWorldTexel));
  float lo = min(lm, min(min(nw, ne), min(sw, se)));
  float hi = max(lm, max(max(nw, ne), max(sw, se)));
  if (hi - lo < max(0.03, hi * 0.1)) return m;

  // Along the edge: the luma gradient turned by 90 degrees. n is +y.
  vec2 dir = vec2(nw + ne - sw - se, nw + sw - ne - se);
  float reduce = max((nw + ne + sw + se) * 0.25 * FXAA_REDUCE_MUL, FXAA_REDUCE_MIN);
  dir *= 1.0 / (min(abs(dir.x), abs(dir.y)) + reduce);
  dir = clamp(dir, -FXAA_SPAN, FXAA_SPAN) * uWorldTexel;
  vec3 near = 0.5 * (world(uv - dir / 6.0) + world(uv + dir / 6.0));
  vec3 far = 0.5 * near + 0.25 * (world(uv - 0.5 * dir) + world(uv + 0.5 * dir));
  float l = luminance3(far);
  return l < lo || l > hi ? near : far;
}

void main() { outColor = vec4(fxaa(vUv), 1.0); }
