in vec3 vAt; in float vNear; flat in vec2 vLook; out vec4 outColor;
uniform sampler2D tDepth; uniform vec2 uRange, uSize;
void main() {
  float z = texelFetch(tDepth, ivec2(gl_FragCoord.xy), 0).r; if (z < 1.0 && uRange.x * uRange.y / (uRange.y - z * (uRange.y - uRange.x)) < 1.0 / vNear) discard;
  // Round at both ends.
  float x = max(0.0, abs(vAt.x) - vAt.z) / (1.0 - vAt.z), r = length(vec2(x, vAt.y)); if (r >= 1.0) discard;
  bool isTheirs = mod(vLook.x, 2.0) > 0.5, isFlash = vLook.x > 1.5; vec3 tint = isTheirs ? vec3(2.6, 0.22, 0.06) : vec3(0.22, 0.8, 2.6);
  float off = 1.0 - r, tail = isFlash ? 1.0 : 0.25 + 0.75 * smoothstep(-1.0, 0.8, vAt.x);
  // A flash is seen on a shield as white, whoever fired.
  if (isFlash) tint = mix(tint, vec3(1.2, 1.6, 2.4), 0.6);
  outColor = vec4((mix(tint, vec3(1.0), isTheirs && !isFlash ? 0.28 : 0.7) * (isTheirs && !isFlash ? 9.0 : 14.0) * smoothstep(0.32, 0.12, r) + tint * 1.7 * off * off * off) * vLook.y * tail, 0.0);
}
