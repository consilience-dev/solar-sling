// Light to picture, with the game's own film curve.
uniform sampler2D tWorld, tBloom; uniform float uBloom, uExposure, uAspect; uniform int uFrame;
/** Seen through his window: how much of its frame shows, out of focus. As a reflection in glass: how bright it is. */
uniform float uWindow, uGlass;
in vec2 vUv; out vec4 outColor;
#include <common>
#include <agx>
// The opening of his window, in shares of the picture from its top left: the frame leans in from the left, then runs along below.
float opening(vec2 p) {
  float left = p.y < 0.5 ? 0.10 - 0.07 * p.y : 0.065 + 0.346 * (p.y - 0.5);
  float below = p.x < 0.42 ? 0.763 + 0.462 * (p.x - 0.156) : 0.885 + 0.026 * (p.x - 0.42);
  return min((p.x - left) * uAspect, below - p.y);
}
// The frame itself, out of focus: a black seal at the glass, a metal edge that the sky catches, then the dark wall with a seam.
vec3 frameAt(float d) {
  vec3 wall = vec3(0.045, 0.052, 0.066) * smoothstep(-0.34, -0.05, d) + vec3(0.012, 0.014, 0.019);
  wall += vec3(0.075, 0.085, 0.1) * exp(-pow((d + 0.056) / 0.02, 2.0)) - vec3(0.03) * exp(-pow((d + 0.135) / 0.008, 2.0));
  return max(wall, 0.0) * smoothstep(-0.006, -0.05, d);
}
void main() {
  vec2 at = uGlass > 0.0 ? vec2(1.0 - vUv.x, vUv.y) : vUv;
  vec3 c = max(texture(tWorld, at).rgb, 0.0) + uBloom * texture(tBloom, at).rgb; vec2 q = (vUv - 0.5) * vec2(uAspect, 1.0) / length(vec2(uAspect, 1.0)) * 2.0;
  c = agxTonemap(c * uExposure * (1.0 - 0.25 * smoothstep(0.35, 1.0, length(q))), 1.3, 1.12);
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy + float(uFrame % 64) * 5.588238, vec2(0.06711056, 0.00583715)))) - 0.5;
  outColor = vec4(linearToSrgb(c) + grain / 255.0, 1.0);
  if (uWindow > 0.0) outColor.rgb = mix(frameAt(opening(vec2(vUv.x, 1.0 - vUv.y))), outColor.rgb,
    mix(1.0, smoothstep(-0.012, 0.02, opening(vec2(vUv.x, 1.0 - vUv.y))), uWindow));
  // Light on clear glass adds to what is behind it.
  // Her face and shoulders are bright, so less of it is seen before them.
  if (uGlass > 0.0) {
    outColor.rgb /= 1.0 + 3.0 * max(outColor.r, max(outColor.g, outColor.b)); // stars are only a hint
    vec2 p = vec2((vUv.x - 0.5) * uAspect, 1.0 - vUv.y);
    float wide = 0.2 + 0.28 * smoothstep(0.5, 0.85, p.y), her = smoothstep(1.25, 0.8, abs(p.x) / wide) * smoothstep(0.12, 0.28, p.y);
    outColor = vec4(outColor.rgb * uGlass * (1.0 - 0.75 * her), 0.0);
  }
}
