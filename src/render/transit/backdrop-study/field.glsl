precision highp float;
precision highp int;

// Pass 1, low resolution: the smooth fields that lay out the picture.
uniform vec2 uExtent;
uniform vec4 uOffsets[2];
uniform vec4 uSpine;     // direction.xy, offset, bend
uniform vec3 uKnots[3];  // position.xy, radius
uniform vec4 uBank;      // direction.xy, distance, amount
uniform vec4 uGalaxy;
uniform float uFeatures[5];
uniform float uNebula;
uniform vec4 uCloud;     // river, patches, bias, dark
uniform float uHeat;
uniform float uKind;
uniform vec4 uBand;
uniform vec4 uHero;

in vec2 vUv;
layout(location = 0) out vec4 outWarp;
layout(location = 1) out vec4 outMask;

#include <studyNoise>

void main() {
  vec2 p = (vUv - 0.5) * uExtent;
  vec2 w1 = vec2(fbm(p * 1.25 + uOffsets[0].xy, 4), fbm(p * 1.25 + uOffsets[0].zw, 4));
  vec2 w2 = vec2(fbm(p * 2.6 + 1.5 * w1 + uOffsets[1].xy, 5), fbm(p * 2.6 + 1.5 * w1 + uOffsets[1].zw, 5));
  outWarp = vec4(w1, w2);

  // A bent river of cloud crosses the frame; open sky is left on both sides of it.
  vec2 q = p + 0.30 * w1;
  float along = dot(q, uSpine.xy);
  float across = dot(q, vec2(-uSpine.y, uSpine.x)) - uSpine.z - uSpine.w * (along * along - 0.25);
  float width = mix(0.13, 0.46, uNebula) * (1.0 + 0.6 * w2.x);
  float river = exp(-across * across / (width * width));
  float patches = smoothstep(-0.15, 0.6, fbm(p * 1.1 + uOffsets[1].wx + 0.6 * w1, 4) + 0.35 * uNebula);
  // STUDY: the dark kinds lay their dust along the band of the galaxy instead of the river.
  if (uKind == 2.0) {
    float d = dot(p + 0.22 * w1 + 0.10 * w2, vec2(-uBand.y, uBand.x)) - uBand.z;
    // The great rift: it swells, thins and breaks along its length.
    float swell = smoothstep(-0.75, 0.55, fbm(p * 1.7 + uOffsets[0].zy, 3));
    float lane = exp(-d * d / (0.004 + 0.03 * swell * swell)) * smoothstep(0.02, 0.35, swell);
    // A net of thin tendrils leaves it on both sides.
    float net = 1.0 - abs(fbm(p * 3.1 + 1.2 * w1 + uOffsets[1].yx, 4));
    float tendrils = smoothstep(0.80, 0.97, net) * exp(-d * d / 0.05);
    river = max(lane, 0.85 * tendrils);
  }
  float mask = max(river * uCloud.x, 0.75 * patches * uNebula * uCloud.y);
  if (uKind == 4.0 || uKind == 3.0) {
    // Keep cloud off the subject.
    vec2 hg = (p - uHero.xy) / (uKind == 4.0 ? 1.1 * uHero.z : 5.0 * uHero.z);
    mask -= 0.9 * exp(-dot(hg, hg));
  }

  // Keep the sky open around the distant galaxy.
  vec2 g = (p - uGalaxy.xy) / (1.25 * uGalaxy.z);
  mask -= uFeatures[2] * 0.75 * exp(-dot(g, g));

  float heat = 0.0;
  for (int i = 0; i < 3; i++) {
    vec2 d = (q - uKnots[i].xy) / uKnots[i].z;
    heat += exp(-dot(d, d));
  }
  float hue = 0.92 * smoothstep(-0.12, 0.55, 0.9 * w1.y + 0.5 * across + 0.35 * w2.y);
  float bank = dot(p + 0.22 * w1 + 0.06 * w2, uBank.xy) - uBank.z;
  outMask = vec4(mask, hue, min(heat, 1.2) * uHeat, bank);
}
