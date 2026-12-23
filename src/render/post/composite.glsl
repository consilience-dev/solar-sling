// HDR scene + bloom -> exposure, vignette, AgX, saturation, lift. Writes display-referred sRGB values in half float.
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
in vec2 vUv;
out vec4 outColor;

#include <common>
#include <agx>

vec3 light(vec2 uv) {
  vec3 c = textureLod(tHdr, uv, 0.0).rgb;
  if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0);
  return max(c, 0.0) + uBloom * textureLod(tBloom, uv, 0.0).rgb;
}

void main() {
  vec2 d = vUv - 0.5;
  vec3 c;
  if (uAberration > 0.0) {
    vec2 shift = d * uAberration * 2.0 * dot(d, d);
    c = vec3(light(vUv + shift).r, light(vUv).g, light(vUv - shift).b);
  } else {
    c = light(vUv);
  }
  c *= uExposure * mix(1.0, texelFetch(tExposure, ivec2(0), 0).r, uAutoExposure);

  vec2 q = d * vec2(uAspect, 1.0) / length(vec2(uAspect, 1.0)) * 2.0;
  c *= 1.0 - uVignette * smoothstep(0.35, 1.0, length(q));

  c = agxTonemap(c, uSaturation, uContrast);
  c = uLift + c * (1.0 - uLift);
  outColor = vec4(linearToSrgb(c), 1.0);
}
