// World (upscaled) + overlay + overlay glow -> dithered 8-bit sRGB.
uniform sampler2D tWorld;
uniform sampler2D tOverlay;
uniform sampler2D tOverlayGlow;
uniform sampler2D uBlueNoise;
uniform float uSharpen;
uniform float uOverlay;
uniform float uOverlayGlow;
uniform vec2 uOverlayShade;
uniform ivec2 uDitherOffset;
in vec2 vUv;
out vec4 outColor;

#include <common>

vec4 cubic(float f) {
  // Catmull-Rom: it goes through every pixel of the world, so it does not soften as bilinear scaling does.
  return vec4(f * (-0.5 + f * (1.0 - 0.5 * f)), 1.0 + f * f * (1.5 * f - 2.5), f * (0.5 + f * (2.0 - 1.5 * f)), f * f * (0.5 * f - 0.5));
}

/** The world at canvas size. Edges stay as steep as they were, and are drawn out a little, but never past their sides. */
vec3 worldAt(vec2 uv) {
  ivec2 size = textureSize(tWorld, 0);
  vec2 at = uv * vec2(size) - 0.5;
  ivec2 cell = ivec2(floor(at));
  vec2 f = at - vec2(cell);
  vec4 wx = cubic(f.x);
  vec4 wy = cubic(f.y);
  vec3 sharp = vec3(0.0);
  vec3 soft = vec3(0.0);
  vec3 lo = vec3(1e3);
  vec3 hi = vec3(-1e3);
  for (int y = 0; y < 4; y++) {
    for (int x = 0; x < 4; x++) {
      vec3 c = texelFetch(tWorld, clamp(cell + ivec2(x, y) - 1, ivec2(0), size - 1), 0).rgb;
      sharp += wx[x] * wy[y] * c;
      vec2 away = abs(vec2(x, y) - 1.0 - f);
      vec2 near = max(vec2(0.0), 2.0 - away);
      soft += near.x * near.y * c;
      if (x > 0 && x < 3 && y > 0 && y < 3) {
        lo = min(lo, c);
        hi = max(hi, c);
      }
    }
  }
  soft /= 16.0;
  // Flat parts have no edge to draw out, only their grain, and hard edges have enough.
  vec3 range = hi - lo;
  float amount = uSharpen * smoothstep(0.004, 0.03, max(range.r, max(range.g, range.b)));
  vec3 c = sharp + amount * (sharp - soft);
  return clamp(c, lo - 0.08 * range, hi + 0.08 * range);
}

void main() {
  vec3 c = srgbToLinear(max(worldAt(vUv), 0.0));
  if (uOverlay > 0.0) {
    vec4 mark = uOverlay * textureLod(tOverlay, vUv, 0.0); // premultiplied
    vec4 halo = uOverlay * textureLod(tOverlayGlow, vUv, 0.0);
    c *= 1.0 - min(uOverlayShade.x * halo.a, uOverlayShade.y);
    float peak = max(mark.r, max(mark.g, mark.b));
    c = c * (1.0 - clamp(mark.a, 0.0, 1.0)) + mark.rgb / max(1.0, peak);
    vec3 glow = 1.0 - exp(-uOverlayGlow * halo.rgb);
    c = 1.0 - (1.0 - saturate3(c)) * (1.0 - glow);
  }
  outColor = vec4(linearToSrgb(c) + ditherRgb(uBlueNoise, ivec2(gl_FragCoord.xy) + uDitherOffset), 1.0);
}
