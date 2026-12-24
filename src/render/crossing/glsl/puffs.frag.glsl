#include <noise>
uniform float uPower;
uniform float uClock;
uniform vec3 uCore;
uniform vec3 uEdge;
in vec2 vAt;
in float vLight;
flat in float vSeed;
out vec4 outColor;
void main() {
  float r = length(vAt);
  // Tongues that lick outward.
  float turn = atan(vAt.y, vAt.x);
  float lick = snoise(vec3(2.2 * cos(turn), 2.2 * sin(turn), vSeed * 3.7 + r * 1.6 - uClock * 2.0));
  float edge = 0.72 + 0.26 * lick;
  float ball = pow(max(0.0, 1.0 - r / edge), 1.5);
  vec3 light = mix(uEdge, mix(uEdge, uCore, 0.7), ball) * ball;
  outColor = vec4(light * vLight * uPower * PUFF_LIGHT, 0.0);
}
