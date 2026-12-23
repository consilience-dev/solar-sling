precision highp float;
precision highp int;

// Pass 2, full resolution: three warped fbm layers of six octaves, the whole noise budget of the bake.
uniform vec2 uExtent;
uniform vec4 uOffsets[2];
uniform vec4 uSpine;
uniform float uNebula;
uniform sampler2D tWarp;
uniform sampler2D tMask;

in vec2 vUv;
out vec4 outHeight;

#include <backdropNoise>
#include <backdropPlace>

void main() {
  vec2 p = (vUv - 0.5) * uExtent;
  vec4 w = texture(tWarp, vUv);
  vec4 m = texture(tMask, vUv);
  vec2 warp = 0.42 * w.xy + 0.20 * w.zw;

  float puffs = billow(p * 2.1 + 1.5 * warp + uOffsets[1].zy, 6);

  // Silk: stretched along the river so it reads as brush-drawn strands.
  vec2 q = p + 0.9 * warp;
  vec2 silkP = vec2(dot(q, uSpine.xy) * 1.5, dot(q, vec2(-uSpine.y, uSpine.x)) * 4.2);
  float silk = fbm(silkP + uOffsets[0].wx, 6);

  float haze = fbm(p * 1.4 + 1.1 * warp + uOffsets[0].yz, 6);

  float body = m.x * (0.75 + 0.55 * uNebula) - 0.58 + 0.85 * puffs + 0.26 * silk + 0.14 * uNebula + uCloud.z;
  outHeight = vec4(body, silk, haze, puffs);
}
