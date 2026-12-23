// Quiet painted sky for this folder's shots only.
precision highp float;
precision highp int;

uniform vec2 uResolution;
uniform float uPixelRadius;

#include <planet_noise>

out vec4 outColor;

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) / uResolution.y;
  vec4 warp = pnFbm(vec3(p, 3.0), 1.3, 3);
  float cloud = pnFbm(vec3(p + 0.35 * warp.yz, 7.0), 1.6, 5).x;
  float ribbon = smoothstep(0.55, 0.0, abs(p.y - 0.4 * p.x + 0.5 * warp.x));
  vec3 color = mix(vec3(0.0035, 0.0035, 0.016), vec3(0.012, 0.009, 0.045), smoothstep(-0.5, 0.6, p.y + cloud));
  color += ribbon * smoothstep(-0.25, 0.6, cloud) * mix(vec3(0.03, 0.02, 0.13), vec3(0.13, 0.025, 0.09), smoothstep(-0.2, 0.3, warp.x));
  for (int layer = 0; layer < 2; layer++) {
    vec2 q = p * (layer == 0 ? 14.0 : 46.0) + float(layer) * 91.0;
    vec3 h = pnHash3(ivec3(ivec2(floor(q)), layer));
    float d = length(fract(q) - 0.25 - 0.5 * h.xy) / (layer == 0 ? 14.0 : 46.0);
    float size = layer == 0 ? 0.0016 : 0.0009;
    color += step(0.72, h.z) * mix(vec3(1.0, 0.75, 0.6), vec3(0.65, 0.8, 1.0), h.x) * exp(-d * d / (size * size)) * h.y * 1.6;
  }
  outColor = vec4(color, 1.0);
}
