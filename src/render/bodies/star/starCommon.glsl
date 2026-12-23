#include <star/relativity>

uniform float uTempK;
uniform vec3 uCool;
uniform vec3 uBase;
uniform vec3 uHot;
uniform float uIntensity;
uniform float uPxRadius;

// Ratio to the resting look, so beta = 0 returns exactly the painted colour.
vec3 starDoppler(vec3 dRest) {
  float D = relDoppler(dRest);
  return relBlackbody(uTempK, D) / max(relBlackbody(uTempK, 1.0), vec3(1e-3));
}

vec3 starRamp(float h) {
  return h < 0.5 ? mix(uCool, uBase, smoothstep(0.0, 0.5, h))
                 : mix(uBase, uHot, smoothstep(0.5, 1.0, h));
}
