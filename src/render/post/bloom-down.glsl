// 13-tap downsample. PREFILTER also applies the soft-knee threshold. Alpha then holds log luminance,
// or the input's own alpha with KEEP_ALPHA.
uniform sampler2D tInput;
uniform vec2 uTexel; // half an output texel
#ifdef PREFILTER
uniform vec3 uCurve; // threshold, knee, maximum
uniform sampler2D tSharp; // lies over the input, premultiplied
uniform bool uHasSharp;
#endif
in vec2 vUv;
out vec4 outColor;

#include <common>
#include <safe-sample>

vec4 tap(float x, float y) {
  vec2 uv = vUv + vec2(x, y) * uTexel;
#ifdef PREFILTER
  // A NaN or infinity would spread through every mip. Infinite light counts as the maximum.
  vec4 c = sampleHdr(tInput, uv);
  return vec4(min(c.rgb, uCurve.z), min(c.a, 1.0));
#else
  return textureLod(tInput, uv, 0.0);
#endif
}

#ifdef PREFILTER
/**
 * It has more pixels than the input, about five for each two of the output. Nine filtered reads side by side miss none of
 * them, so that no single glint of metal makes the bloom flicker or passes at full strength.
 */
vec4 sharpAt() {
  vec4 over = vec4(0.0);
  for (int i = 0; i < 9; i++) {
    ivec2 at = ivec2(i % 3, i / 3) - 1;
    vec4 s = sampleHdr(tSharp, vUv + vec2(at) * uTexel);
    over += vec4(min(s.rgb, uCurve.z), min(s.a, 1.0)) * float((2 - abs(at.x)) * (2 - abs(at.y))) / 16.0;
  }
  return over;
}
#endif

void main() {
  vec4 c = 0.125 * (tap(-1.0, -1.0) + tap(1.0, -1.0) + tap(-1.0, 1.0) + tap(1.0, 1.0));
  c += 0.03125 * (tap(-2.0, -2.0) + tap(2.0, -2.0) + tap(-2.0, 2.0) + tap(2.0, 2.0));
  c += 0.0625 * (tap(0.0, -2.0) + tap(-2.0, 0.0) + tap(2.0, 0.0) + tap(0.0, 2.0));
  c += 0.125 * tap(0.0, 0.0);
#ifdef PREFILTER
  if (uHasSharp) {
    vec4 over = sharpAt();
    c.rgb = c.rgb * (1.0 - over.a) + over.rgb;
  }
  float peak = max(c.r, max(c.g, c.b));
#ifdef KEEP_ALPHA
  float alpha = c.a;
#else
  float alpha = log2(luminance3(c.rgb) + 1e-4);
#endif
  float soft = clamp(peak - uCurve.x + uCurve.y, 0.0, 2.0 * uCurve.y);
  soft = soft * soft / (4.0 * uCurve.y + 1e-5);
  c = vec4(c.rgb * max(soft, peak - uCurve.x) / max(peak, 1e-5), alpha);
#endif
  outColor = c;
}
