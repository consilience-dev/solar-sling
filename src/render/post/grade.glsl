// From linear light to what the display shows. The world is graded at its own size, and once more where something sharp
// lies over it, so both must go through here.
uniform sampler2D tHdr;
uniform sampler2D tBloom;
uniform sampler2D tExposure;
uniform float uBloom;
uniform float uExposure;
uniform float uAutoExposure;
uniform float uAberration;
uniform float uVignette;
uniform float uSaturation;
uniform float uContrast;
uniform vec3 uLift;
uniform float uAspect;

#include <common>
#include <agx>
#include <safe-sample>

/** Light with cover in alpha. At speed the colours of a lens split toward the edges. */
vec4 splitLight(sampler2D map, vec2 uv) {
  if (uAberration <= 0.0) return sampleHdr(map, uv);
  vec2 d = uv - 0.5;
  vec2 shift = d * uAberration * 2.0 * dot(d, d);
  vec4 middle = sampleHdr(map, uv);
  return vec4(sampleHdr(map, uv + shift).r, middle.g, sampleHdr(map, uv - shift).b, middle.a);
}
/** Far too soft for the colour split to show, so one sample does. */
vec3 bloomLight(vec2 uv) { return uBloom * textureLod(tBloom, uv, 0.0).rgb; }

/** Display-referred sRGB values. */
vec3 grade(vec3 c, vec2 uv) {
  c *= uExposure * mix(1.0, texelFetch(tExposure, ivec2(0), 0).r, uAutoExposure);
  vec2 q = (uv - 0.5) * vec2(uAspect, 1.0) / length(vec2(uAspect, 1.0)) * 2.0;
  c *= 1.0 - uVignette * smoothstep(0.35, 1.0, length(q));
  c = agxTonemap(c, uSaturation, uContrast);
  c = uLift + c * (1.0 - uLift);
  return linearToSrgb(c);
}
