/** HDR sample in 0..65504. Filtering next to an infinite texel yields NaN, so fall back to the nearest texel. */
vec4 sampleHdr(sampler2D map, vec2 uv) {
  vec4 c = textureLod(map, uv, 0.0);
  if (any(isnan(c))) {
    ivec2 size = textureSize(map, 0);
    c = texelFetch(map, clamp(ivec2(uv * vec2(size)), ivec2(0), size - 1), 0);
    if (any(isnan(c))) return vec4(0.0);
  }
  return clamp(c, 0.0, 65504.0);
}
