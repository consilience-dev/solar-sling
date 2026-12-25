// World (upscaled) + ship and stars at canvas size + overlay + overlay glow -> dithered 8-bit sRGB.
uniform sampler2D tWorld;
uniform sampler2D tOverlay;
uniform sampler2D tOverlayGlow;
uniform sampler2D uBlueNoise;
uniform sampler2D tSharp; // linear light of the ship and the stars, premultiplied
uniform sampler2D tBend;  // where a filter that bends the picture looks instead, as a step from here
uniform bool uHasSharp;
uniform bool uHasBend;
uniform float uSharpen;
uniform float uOverlay;
uniform float uOverlayGlow;
uniform vec2 uOverlayShade;
uniform ivec2 uDitherOffset;
in vec2 vUv;
out vec4 outColor;

#include <grade>

vec4 cubic(float f) {
  // Catmull-Rom: it goes through every pixel of the world, so it does not soften as bilinear scaling does.
  return vec4(f * (-0.5 + f * (1.0 - 0.5 * f)), 1.0 + f * f * (1.5 * f - 2.5), f * (0.5 + f * (2.0 - 1.5 * f)), f * f * (0.5 * f - 0.5));
}

const float GRAIN = 0.004; // up to this range a patch of the world is flat: about one step of the display

/**
 * The world at canvas size. Edges stay as steep as they were, and are drawn out a little, but never past their sides.
 * Scaling up and drawing out are one filter of 4 x 4 pixels. Its middle four come first. Most of space is flat, and there
 * they are all it takes: the rest could move the result by no more than their own range.
 */
vec3 worldAt(vec2 uv) {
  ivec2 size = textureSize(tWorld, 0);
  vec2 at = uv * vec2(size) - 0.5;
  ivec2 cell = ivec2(floor(at));
  vec2 f = at - vec2(cell);
  ivec2 most = size - 1;
  vec3 c11 = texelFetch(tWorld, clamp(cell, ivec2(0), most), 0).rgb;
  vec3 c21 = texelFetch(tWorld, clamp(cell + ivec2(1, 0), ivec2(0), most), 0).rgb;
  vec3 c12 = texelFetch(tWorld, clamp(cell + ivec2(0, 1), ivec2(0), most), 0).rgb;
  vec3 c22 = texelFetch(tWorld, clamp(cell + ivec2(1), ivec2(0), most), 0).rgb;
  vec3 lo = min(min(c11, c21), min(c12, c22));
  vec3 hi = max(max(c11, c21), max(c12, c22));
  vec3 range = hi - lo;
  float widest = max(range.r, max(range.g, range.b));
  if (widest < GRAIN) return mix(mix(c11, c21, f.x), mix(c12, c22, f.x), f.y);

  // Flat parts have no edge to draw out, only their grain, and hard edges have enough.
  float amount = uSharpen * smoothstep(GRAIN, 0.03, widest);
  vec4 wx = (1.0 + amount) * cubic(f.x);
  vec4 wy = cubic(f.y);
  // What is taken away again for the drawing out: a tent four pixels wide.
  vec4 tx = amount / 16.0 * vec4(1.0 - f.x, 2.0 - f.x, 1.0 + f.x, f.x);
  vec4 ty = vec4(1.0 - f.y, 2.0 - f.y, 1.0 + f.y, f.y);
#define WEIGHT(x, y) (wx[x] * wy[y] - tx[x] * ty[y])
  vec3 c = WEIGHT(1, 1) * c11 + WEIGHT(2, 1) * c21 + WEIGHT(1, 2) * c12 + WEIGHT(2, 2) * c22;
  // Both pixels of a side have weights of one sign, so one filtered read between them gives the pair.
  vec2 texel = 1.0 / vec2(size);
  vec2 base = vec2(cell) + 0.5;
#define PAIR(a, b, from, step) if (abs(a + b) > 1e-5) c += (a + b) * textureLod(tWorld, (base + from + step * (b / (a + b))) * texel, 0.0).rgb
  float a, b;
  a = WEIGHT(1, 0); b = WEIGHT(2, 0); PAIR(a, b, vec2(0.0, -1.0), vec2(1.0, 0.0));
  a = WEIGHT(1, 3); b = WEIGHT(2, 3); PAIR(a, b, vec2(0.0, 2.0), vec2(1.0, 0.0));
  a = WEIGHT(0, 1); b = WEIGHT(0, 2); PAIR(a, b, vec2(-1.0, 0.0), vec2(0.0, 1.0));
  a = WEIGHT(3, 1); b = WEIGHT(3, 2); PAIR(a, b, vec2(2.0, 0.0), vec2(0.0, 1.0));
  c += WEIGHT(0, 0) * texelFetch(tWorld, clamp(cell - 1, ivec2(0), most), 0).rgb;
  c += WEIGHT(3, 0) * texelFetch(tWorld, clamp(cell + ivec2(2, -1), ivec2(0), most), 0).rgb;
  c += WEIGHT(0, 3) * texelFetch(tWorld, clamp(cell + ivec2(-1, 2), ivec2(0), most), 0).rgb;
  c += WEIGHT(3, 3) * texelFetch(tWorld, clamp(cell + 2, ivec2(0), most), 0).rgb;
  return clamp(c, lo - 0.08 * range, hi + 0.08 * range);
}

/** The graded world at canvas size, with what is sharp laid over its light. */
vec3 pictureAt(vec2 uv) {
  vec3 world = max(worldAt(uv), 0.0);
  if (!uHasSharp) return world;
  vec4 sharp = splitLight(tSharp, uv);
  float open = 1.0 - min(sharp.a, 1.0);
  if (open == 1.0 && max(sharp.r, max(sharp.g, sharp.b)) < 1e-5) return world;
  vec3 light = splitLight(tHdr, uv).rgb;
  vec3 bloom = bloomLight(uv);
  // Graded with it, and what filters and upscaling made of the world where that can still be seen.
  return max(grade(light * open + sharp.rgb + bloom, uv) + open * (world - grade(light + bloom, uv)), 0.0);
}

void main() {
  vec2 uv = vUv;
  if (uHasBend) uv = clamp(uv + textureLod(tBend, vUv, 0.0).xy, 0.0, 1.0);
  vec3 c = srgbToLinear(pictureAt(uv));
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
