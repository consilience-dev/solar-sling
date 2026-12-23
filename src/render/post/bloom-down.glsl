// 13-tap downsample. PREFILTER also applies the soft-knee threshold. Alpha then holds log luminance,
// or the input's own alpha with KEEP_ALPHA.
uniform sampler2D tInput;
uniform vec2 uTexel; // half an output texel
#ifdef PREFILTER
uniform vec3 uCurve; // threshold, knee, maximum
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

void main() {
  vec4 c = 0.125 * (tap(-1.0, -1.0) + tap(1.0, -1.0) + tap(-1.0, 1.0) + tap(1.0, 1.0));
  c += 0.03125 * (tap(-2.0, -2.0) + tap(2.0, -2.0) + tap(-2.0, 2.0) + tap(2.0, 2.0));
  c += 0.0625 * (tap(0.0, -2.0) + tap(-2.0, 0.0) + tap(2.0, 0.0) + tap(0.0, 2.0));
  c += 0.125 * tap(0.0, 0.0);
#ifdef PREFILTER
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
