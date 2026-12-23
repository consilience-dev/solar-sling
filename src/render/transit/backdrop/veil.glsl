precision highp float;
precision highp int;

// Foreground cloud bank, premultiplied alpha. It parallaxes in front of the first star layer.
uniform vec2 uExtent;
uniform vec3 uPal[5];
uniform vec3 uAcc[5];
uniform vec4 uOffsets[2];
uniform vec4 uBank;
uniform sampler2D tWarp;
uniform sampler2D tMask;

in vec2 vUv;
out vec4 outColor;

#include <backdropNoise>
#include <backdropPalette>

float bank(vec2 uv) {
  vec2 p = (uv - 0.5) * uExtent;
  vec4 w = texture(tWarp, uv);
  return texture(tMask, uv).w + 0.16 * fbm(p * 2.9 + 0.7 * w.xy + 0.7 * w.zw + uOffsets[0].zx, 5)
    + 0.09 * abs(gnoise(p * 4.5 + 1.2 * w.xy + 0.5 * w.zw));
}

void main() {
  const float STEP = 0.004;
  vec2 e = vec2(STEP) / uExtent;
  float h = bank(vUv);
  vec2 grad = vec2(bank(vUv + vec2(e.x, 0)) - h, bank(vUv + vec2(0, e.y)) - h) / STEP;
  // The bank thickens away from the sky, so a falling height faces the light.
  float facing = -dot(grad, -uBank.xy) / (1.6 + length(grad));
  float strands = texture(tWarp, vUv).z;
  float alpha = smoothstep(0.0, 0.07, h) * uBank.w;
  float contour = 0.5 + 0.5 * sin(h * 52.0 + 3.0 * strands);
  float rim = exp(-max(h, 0.0) * 9.0);
  float t = 0.13 + 0.24 * rim + 0.13 * facing + 0.12 * (contour - 0.5) * (0.4 + rim) + 0.10 * strands;
  float hue = 0.35 + 0.5 * strands;
  vec3 color = mixRoot(ramp(uPal, t), ramp(uAcc, t), clamp(hue, 0.0, 0.8)) * (0.50 + 0.9 * rim);
  // A lit fringe: a hot line on the crest, falling into palette colour just behind it.
  float crest = smoothstep(0.01, 0.045, h) * exp(-max(h - 0.045, 0.0) * 55.0);
  float lit = smoothstep(-0.1, 0.5, facing);
  color += uPal[3] * uPal[3] * rim * rim * lit * 0.22 * (0.4 + contour);
  color += uPal[4] * uPal[4] * crest * lit * (0.25 + 0.5 * smoothstep(-0.2, 0.5, strands));
  outColor = vec4(color * alpha, alpha * 0.96);
}
