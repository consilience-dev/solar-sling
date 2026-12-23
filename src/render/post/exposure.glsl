// Eye adaptation into a 1x1 target. Reads log luminance from the alpha of the smallest bloom mip.
uniform sampler2D tSmallest;
uniform sampler2D tPrevious;
uniform float uBlend; // 1 = jump to the target at once
uniform float uKey;
uniform vec2 uRange;
out vec4 outColor;

void main() {
  float sum = 0.0;
  float total = 0.0;
  for (int y = 0; y < 8; y++) {
    for (int x = 0; x < 8; x++) {
      vec2 uv = (vec2(x, y) + 0.5) / 8.0;
      vec2 d = uv - 0.5;
      float w = exp(-4.0 * dot(d, d));
      sum += w * textureLod(tSmallest, uv, 0.0).a;
      total += w;
    }
  }
  float target = clamp(uKey / exp2(sum / total), uRange.x, uRange.y);
  float previous = texelFetch(tPrevious, ivec2(0), 0).r;
  // Adapt in stops, so brightening and darkening feel the same.
  float next = uBlend >= 1.0 || previous <= 0.0 ? target : exp2(mix(log2(previous), log2(target), uBlend));
  outColor = vec4(next, 0.0, 0.0, 1.0);
}
