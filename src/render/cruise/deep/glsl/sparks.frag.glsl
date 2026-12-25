in vec3 vColor;
in float vSize;
out vec4 outColor;
void main() {
  vec2 p = (gl_PointCoord - 0.5) * vSize;
  float r2 = dot(p, p);
  float rim = 1.0 - smoothstep(0.5, 1.0, 2.0 * sqrt(r2) / vSize);
  float core = exp(-r2 / 1.5);
  float peak = max(vColor.r, max(vColor.g, vColor.b));
  outColor = vec4(mix(vColor, vec3(peak), 0.4 * core) * (core + 0.055 / (0.6 + 0.35 * r2)) * rim, 0.0);
}
