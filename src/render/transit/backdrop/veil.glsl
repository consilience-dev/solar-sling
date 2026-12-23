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
  return texture(tMask, uv).w + 0.34 * (billow(p * 2.4 + 0.5 * w.xy + 0.25 * w.zw + uOffsets[0].zx, 5) - 0.25);
}

void main() {
  const float STEP = 0.004;
  vec2 e = vec2(STEP) / uExtent;
  float h = bank(vUv);
  vec2 grad = vec2(bank(vUv + vec2(e.x, 0)) - h, bank(vUv + vec2(0, e.y)) - h) / STEP;
  // The bank thickens away from the sky, so a falling height faces the light.
  float facing = -dot(grad, -uBank.xy) / (2.0 + length(grad));
  float strands = texture(tWarp, vUv).z;
  float alpha = smoothstep(0.0, 0.07, h) * uBank.w;
  float contour = 0.5 + 0.5 * sin(h * 46.0 + 2.5 * strands);
  float rim = exp(-max(h, 0.0) * 9.0);
  float t = 0.20 + 0.30 * rim + 0.16 * facing + 0.10 * (contour - 0.5) + 0.08 * strands;
  float hue = 0.35 + 0.5 * strands;
  vec3 color = mixRoot(ramp(uPal, t), ramp(uAcc, t), clamp(hue, 0.0, 0.8)) * (0.45 + 0.7 * rim);
  vec3 fire = uPal[4] * uPal[4];
  color += fire * smoothstep(0.02, 0.06, h) * exp(-max(h - 0.06, 0.0) * 30.0) * max(facing, 0.0) * 0.55;
  outColor = vec4(color * alpha, alpha * 0.96);
}
