// World (upscaled) + overlay + overlay glow -> dithered 8-bit sRGB.
uniform sampler2D tWorld;
uniform sampler2D tOverlay;
uniform sampler2D tOverlayGlow;
uniform sampler2D uBlueNoise;
uniform float uOverlay;
uniform float uOverlayGlow;
uniform vec2 uOverlayShade;
uniform ivec2 uDitherOffset;
in vec2 vUv;
out vec4 outColor;

#include <common>

void main() {
  vec3 c = srgbToLinear(textureLod(tWorld, vUv, 0.0).rgb);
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
