// 9-tap tent, blended additively onto the next larger mip.
uniform sampler2D tInput;
uniform vec2 uTexel; // one input texel
uniform float uScatter;
in vec2 vUv;
out vec4 outColor;

vec4 tap(float x, float y) { return textureLod(tInput, vUv + vec2(x, y) * uTexel, 0.0); }

void main() {
  vec4 c = 4.0 * tap(0.0, 0.0);
  c += 2.0 * (tap(-1.0, 0.0) + tap(1.0, 0.0) + tap(0.0, -1.0) + tap(0.0, 1.0));
  c += tap(-1.0, -1.0) + tap(1.0, -1.0) + tap(-1.0, 1.0) + tap(1.0, 1.0);
  outColor = c * uScatter / 16.0;
}
