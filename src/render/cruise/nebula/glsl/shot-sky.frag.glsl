// Backdrop for the nebula shots: a soft galaxy band, seen at speed.
#include <common>
#include <noise>
#include <relativity>
uniform vec3 uDeep;
uniform vec3 uGlow;
uniform float uBand;
in vec3 vRay;
out vec4 outColor;

void main() {
  vec3 seen = normalize(vRay);
  vec3 d = relUnaberrate(seen);
  float D = relDopplerApparent(seen);
  float lat = dot(d, normalize(vec3(0.25, 0.95, 0.1))) + 0.12 * (fbm(d * 2.2, 3) - 0.5);
  float haze = fbm(domainWarp(d * 1.6 + 4.0, 0.7, 3), 4);
  float band = exp(-lat * lat * 14.0) * (0.35 + haze);
  vec3 color = 0.11 * uBand * band * relBlackbody(4600.0, D);
  color += 0.35 * smoothstep(0.35, 0.8, haze) * relSurface(uGlow, 9000.0, D);
  outColor = vec4(color + uDeep * 0.6, 1.0);
}
