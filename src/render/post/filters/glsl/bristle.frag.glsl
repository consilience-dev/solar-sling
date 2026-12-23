// Half resolution. Height of the paint: noise smeared along the flow, so it forms long curved strokes.
// r = broad strokes, g = single hairs, both about -1..1.
uniform sampler2D tTensor;
uniform sampler2D tNoise;
uniform vec4 uRest;
uniform vec2 uTexel; // of the full picture
uniform vec2 uWidth; // broad and hair width, full pixels
uniform float uStep; // full pixels
uniform float uGain;
in vec2 vUv;
out vec4 outColor;

#include <flow>

const int STEPS = 7;

vec2 paintNoise(vec2 pixel) {
  float size = float(textureSize(tNoise, 0).x);
  return vec2(
    textureLod(tNoise, pixel / (size * uWidth.x), 0.0).r,
    textureLod(tNoise, pixel / (size * uWidth.y) + 0.37, 0.0).g
  ) - 0.5;
}

void main() {
  vec2 start = vUv / uTexel;
  vec2 sum = paintNoise(start);
  float weight = 1.0;
  for (int side = -1; side <= 1; side += 2) {
    vec2 p = start;
    vec2 last = vec2(0.0);
    for (int i = 0; i < STEPS; i++) {
      vec2 along = flowFrom(textureLod(tTensor, p * uTexel, 0.0).rgb, p, uRest).along;
      // The flow has no sign. Keep going the way we came.
      if (i == 0) along *= float(side);
      else if (dot(along, last) < 0.0) along = -along;
      last = along;
      p += along * uStep;
      float w = 1.0 - float(i + 1) / float(STEPS + 1);
      sum += w * paintNoise(p);
      weight += w;
    }
  }
  outColor = vec4(clamp(uGain * sum / weight, -1.0, 1.0), 0.0, 1.0);
}
