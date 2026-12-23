#include <star/relativity>

uniform float uTempK;
uniform vec3 uCool;
uniform vec3 uBase;
uniform vec3 uHot;
uniform float uIntensity;
uniform float uPxRadius;

// Ratio to the resting look, so beta = 0 returns exactly the painted colour.
vec3 starDoppler(vec3 dRest) {
  if (uRelBeta == 0.0) return vec3(1.0); // also keeps stars lit while the lookup textures are unset
  float D = relDoppler(dRest);
  return relBlackbody(uTempK, D) / max(relBlackbody(uTempK, 1.0), vec3(1e-3));
}

vec3 starRamp(float h) {
  return h < 0.5 ? mix(uCool, uBase, smoothstep(0.0, 0.5, h))
                 : mix(uBase, uHot, smoothstep(0.5, 1.0, h));
}

uniform float uGlint;
uniform float uGlintReach;   // star radii
uniform float uGlintTurn;    // rad
uniform vec3 uHalo;

// Four-point glint at `q`, in units of the visible disc radius. Drawn by both the disc and the glow
// so that it crosses the star without a break and nearer bodies still cover it.
vec3 starGlint(vec2 q) {
  float c = cos(uGlintTurn), s = sin(uGlintTurn);
  vec2 g = abs(mat2(c, -s, s, c) * q);
  float px = max(uPxRadius, 0.5);
  float thin = max(min(0.07, 3.5 / px), 0.75 / px);
  vec2 taper = max(1.0 - g / uGlintReach, 0.0);
  vec2 w = thin * (0.12 + taper * taper * 1.2);
  vec2 across = exp(-(g.yx * g.yx) / (w * w));
  float spikes = across.x * pow(taper.x, 3.0) + across.y * pow(taper.y, 3.0);
  float core = exp(-dot(q, q) * 3.0);
  return uGlint * (mix(uHalo, vec3(1.0), 0.4) * spikes + vec3(0.8) * core);
}
