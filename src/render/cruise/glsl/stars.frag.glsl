in vec3 vColor;
in float vSize;
out vec4 outColor;

void main() {
  vec2 p = (gl_PointCoord - 0.5) * vSize;
  float r2 = dot(p, p);
  float rim = 1.0 - smoothstep(0.55, 1.0, 2.0 * sqrt(r2) / vSize);
  float peak = max(vColor.r, max(vColor.g, vColor.b));
  // Bright stars get a wider core, not only a brighter one.
  float core = CORE_PX * (1.0 + 0.35 * log2(1.0 + peak));
  float light = exp(-r2 / (core * core)) + HALO / (1.0 + r2);
  vec2 a = abs(p);
  light += smoothstep(GLINT_FROM, 3.0 * GLINT_FROM, peak) * 2.0 * HALO *
           (exp(-a.x * 1.5) / (1.0 + a.y * 0.35) + exp(-a.y * 1.5) / (1.0 + a.x * 0.35));
  // Hot cores go to white, colour stays in the halo.
  vec3 color = mix(vColor, vec3(peak), 0.45 * exp(-r2 / (core * core)));
  outColor = vec4(color * light * rim, 1.0);
}
