// Dark indigo test backdrop with a few faint stars. Only used by shots.
uniform vec2 uSize;
out vec4 outColor;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uSize) / uSize.y;
  vec3 color = mix(vec3(0.0035, 0.003, 0.018), vec3(0.016, 0.009, 0.05), smoothstep(-0.7, 0.8, p.y + 0.4 * p.x));
  for (int layer = 0; layer < 2; layer++) {
    float cells = layer == 0 ? 34.0 : 9.0;
    vec2 q = p * cells + float(layer) * 37.0;
    vec2 cell = floor(q);
    vec2 at = 0.2 + 0.6 * vec2(hash(cell + 1.3), hash(cell + 2.9));
    float d = length(fract(q) - at) / cells * uSize.y;
    float on = step(layer == 0 ? 0.72 : 0.8, hash(cell + 7.7));
    vec3 tint = mix(vec3(1.0, 0.6, 0.35), vec3(0.5, 0.7, 1.0), hash(cell + 5.1));
    color += on * tint * exp(-d * d / (layer == 0 ? 0.8 : 2.0)) * (0.1 + 0.6 * hash(cell + 3.3));
  }
  outColor = vec4(color, 1.0);
}
