in vec3 vColor;
in float vSize;
out vec4 outColor;

void main() {
  vec2 q = 2.0 * gl_PointCoord - 1.0;
  float r = length(q);
  if (r >= 1.0) discard;
  float px = r * 0.5 * vSize;
  float peak = max(vColor.r, max(vColor.g, vColor.b));
  float core = exp(-px * px / (CORE_PX * CORE_PX));
  float halo = HALO / (1.0 + px * px * 0.35);
  vec2 a = abs(q) * 0.5 * vSize;
  float glint = smoothstep(2.0, 6.0, peak) * HALO * (exp(-a.x * 1.4) / (1.0 + 0.3 * a.y) + exp(-a.y * 1.4) / (1.0 + 0.3 * a.x));
  float edge = 1.0 - smoothstep(0.5, 1.0, r);
  outColor = vec4(mix(vColor, vec3(peak), 0.5 * core) * (core + halo + 1.6 * glint) * edge, 1.0);
}
