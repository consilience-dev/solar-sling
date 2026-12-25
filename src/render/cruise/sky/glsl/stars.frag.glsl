#ifdef PROBE
in vec3 vSeen;
out vec4 outColor;
void main() { outColor = vec4(normalize(vSeen), 1.0); }
#else
#include <star-cover>
in vec3 vColor;
in float vSize;
out vec4 outColor;
void main() {
  vec2 p = (gl_PointCoord - 0.5) * vSize;
  float r2 = dot(p, p);
  float rim = 1.0 - smoothstep(0.55, 1.0, 2.0 * sqrt(r2) / vSize);
  float peak = max(vColor.r, max(vColor.g, vColor.b));
  // Bright stars get a wider core, not only a brighter one.
  float core = CORE_PX * (1.0 + 0.32 * log2(1.0 + peak));
  float disc = exp(-r2 / (core * core));
  vec2 a = abs(p);
  float spikes = exp(-a.x * 1.4) / (1.0 + a.y * 0.3) + exp(-a.y * 1.4) / (1.0 + a.x * 0.3);
  float light = disc + HALO / (1.0 + r2) + smoothstep(GLINT.x, GLINT.y, peak) * 2.2 * HALO * spikes;
  // Hot cores go to white, the colour stays in the halo.
  outColor = vec4(mix(vColor, vec3(peak), 0.28 * disc) * light * rim * starCover(), 1.0);
}
#endif
