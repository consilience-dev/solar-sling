uniform sampler2D tDepth, tHeat, tCover; uniform vec2 uSize, uRange;
in vec2 vAt; flat in vec4 vLook; in float vAway;
out vec4 outColor;
vec2 film(float i) {
  vec2 cell = vec2(mod(i, 8.0), 7.0 - floor(i / 8.0)); vec2 uv = (cell + clamp(vAt, 0.01, 0.99)) / 8.0;
  return vec2(texture(tHeat, uv).r, texture(tCover, uv).r);
}
void main() {
  float at = clamp(vLook.x, 0.0, 0.999) * 63.0, i = floor(at); vec2 s = mix(film(i), film(min(i + 1.0, 63.0)), at - i);
  float z = texture(tDepth, gl_FragCoord.xy / uSize).r, n = uRange.x, f = uRange.y;
  float away = z >= 1.0 ? 1e6 : n * f / (f - z * (f - n));
  float soft = clamp((away - vAway) / (0.35 * vLook.w) + 0.3, 0.0, 1.0) * smoothstep(1.0, 0.8, vLook.x);
  // The film keeps its light on a scale of doublings. Hot is white, then yellow, orange, red, soot.
  float lum = (exp2(s.r * 10.32) - 1.0) / 8.0 * vLook.z; float t = log2(1.0 + lum) / 6.0;
  vec3 tint = mix(mix(vec3(1.0, 0.14, 0.02), vec3(1.0, 0.38, 0.07), smoothstep(0.02, 0.36, t)), vec3(1.0, 0.74, 0.40), smoothstep(0.36, 0.95, t));
  vec3 light = tint * min(lum, 26.0) * 0.85 + vec3(0.016, 0.014, 0.016) * s.g;
  // It thins out as it grows: soon the stars show through it.
  float cover = s.g * mix(0.6, 0.95, smoothstep(0.0, 0.25, t)) * mix(1.0, 0.12, smoothstep(0.25, 0.85, vLook.x)); light *= mix(1.0, 0.35, smoothstep(0.4, 1.0, vLook.x));
  outColor = vec4(light, cover) * soft;
}
