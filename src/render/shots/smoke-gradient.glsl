precision highp float;

uniform vec2 uResolution;
out vec4 outColor;

#include <hash>

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x),
             mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
}

float fbm(vec2 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 6; i++) {
    sum += amp * valueNoise(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 17.3;
    amp *= 0.5;
  }
  return sum;
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) / uResolution.y;
  vec2 warp = vec2(fbm(p * 2.5 + 3.0), fbm(p * 2.5 + 9.0));
  float cloud = fbm(p * 2.0 + 2.2 * warp);
  float band = exp(-6.0 * pow(p.y - 0.35 * p.x + 0.35 * (cloud - 0.5), 2.0));

  vec3 color = mix(vec3(0.015, 0.012, 0.05), vec3(0.09, 0.05, 0.22), p.y + 0.5);
  color += band * cloud * mix(vec3(0.15, 0.25, 0.75), vec3(0.95, 0.3, 0.45), smoothstep(0.35, 0.7, warp.x));
  color += band * pow(cloud, 4.0) * vec3(2.2, 1.3, 0.6);

  // One star per cell, sparse, with a soft halo.
  for (int layer = 0; layer < 2; layer++) {
    float cells = layer == 0 ? 9.0 : 34.0;
    vec2 q = p * cells;
    vec2 cell = floor(q) + float(layer) * 91.0;
    float pick = hash21(cell + 4.7);
    vec2 pos = 0.25 + 0.5 * vec2(hash21(cell + 1.3), hash21(cell + 2.9));
    float d = length(fract(q) - pos) / cells;
    float size = layer == 0 ? 0.0035 : 0.0011;
    float halo = smoothstep(0.25, 0.0, d * cells);
    color += step(0.8, pick) * halo * vec3(1.0, 0.93, 0.85) * min(size * size / (d * d), 4.0);
  }

  color = 1.0 - exp(-0.8 * color);
  color = pow(color, vec3(1.0 / 2.2));
  color += (hash21(gl_FragCoord.xy) - 0.5) / 255.0;
  outColor = vec4(color, 1.0);
}
