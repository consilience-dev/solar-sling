#include <noise>
uniform float uPower;
uniform float uClock;
uniform vec3 uCore;
uniform vec3 uEdge;
in vec2 vAt;
in float vNear;
out vec4 outColor;
void main() {
  float s = vAt.x;
  float x = abs(vAt.y);
  // Threads of fire that run away from the ship.
  float thread = snoise(vec3(vAt.y * 3.2, s * 5.0 - uClock * 6.0, 1.7));
  float fine = snoise(vec3(vAt.y * 8.0, s * 11.0 - uClock * 13.0, 5.1));
  // A sheath of rose round a cone of gold round a white heart that thins out along the way.
  float soft = exp(-x * x * 5.0) * (0.72 + 0.34 * thread + 0.2 * fine);
  float cone = exp(-x * x * 26.0) * (0.85 + 0.25 * fine);
  float heart = exp(-x * x * (90.0 + 260.0 * s));
  float beads = 0.8 + 0.35 * cos(s * 46.0) * exp(-s * 5.0);
  float fade = pow(1.0 - s, 1.15);
  vec3 light = uEdge * soft * 0.75 + mix(uEdge, uCore, 0.55) * cone * 1.3 + uCore * heart * 4.5 * beads;
  light *= uPower * fade * (1.0 - smoothstep(0.82, 1.0, x)) * smoothstep(NEAR.x, NEAR.y, vNear);
  outColor = vec4(light, 0.0);
}
