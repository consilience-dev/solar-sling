in vec3 vColor;
in float vSize;
out vec4 outColor;

void main() {
  vec2 p = (gl_PointCoord - 0.5) * vSize;   // pixels at full scale
  float r2 = dot(p, p);
  float rim = 1.0 - smoothstep(0.6, 1.0, 2.0 * sqrt(r2) / vSize);
  float core = exp(-r2 / (STAR_CORE_PX * STAR_CORE_PX));
  float halo = STAR_HALO / (1.0 + r2);
  float peak = max(vColor.r, max(vColor.g, vColor.b));
  // Four-point glint on the brightest few only.
  vec2 a = abs(p);
  float glint = smoothstep(GLINT_FROM, 2.0 * GLINT_FROM, peak) * STAR_HALO *
                (exp(-a.x * 1.6) / (1.0 + a.y * 0.6) + exp(-a.y * 1.6) / (1.0 + a.x * 0.6));
  outColor = vec4(vColor * (core + halo + glint) * rim, 1.0);
}
