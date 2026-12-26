// Light to picture, with the game's own film curve.
uniform sampler2D tWorld, tBloom; uniform float uBloom, uExposure, uAspect; uniform int uFrame;
in vec2 vUv; out vec4 outColor;
#include <common>
#include <agx>
void main() {
  vec3 c = max(texture(tWorld, vUv).rgb, 0.0) + uBloom * texture(tBloom, vUv).rgb; vec2 q = (vUv - 0.5) * vec2(uAspect, 1.0) / length(vec2(uAspect, 1.0)) * 2.0;
  c = agxTonemap(c * uExposure * (1.0 - 0.25 * smoothstep(0.35, 1.0, length(q))), 1.3, 1.12);
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy + float(uFrame % 64) * 5.588238, vec2(0.06711056, 0.00583715)))) - 0.5;
  outColor = vec4(linearToSrgb(c) + grain / 255.0, 1.0);
}
