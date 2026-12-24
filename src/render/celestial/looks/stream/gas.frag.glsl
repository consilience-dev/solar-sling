precision highp float;
precision highp int;
#include <world_noise>

uniform float uClock;
uniform float uFlow;   // times of the fall in a second
uniform float uMelts;  // 1 if it ends in a disc
uniform float uFull;   // how long the whole fall takes
uniform vec3 uCool;
uniform vec3 uHotter;
uniform float uSpan;   // cu between the two
uniform vec3 uSeed;

in float vAlong;
in vec3 vSpot;
in vec3 vSide;
in vec3 vWorld;
out vec4 outColor;

// A stream of gas as three hollow skins inside each other. Each is thin where it is seen face on, so that together they
// look like a body of gas from every side.
void main() {
  vec3 toEye = cameraPosition - vWorld;
  float away = length(toEye);
  float face = abs(dot(normalize(vSide), toEye / away));
  float share = vSpot.x / uFull;
  float flow = vSpot.x * 7.0 - uClock * uFlow * 7.0;
  vec3 q = vec3(cos(vSpot.y) * 1.3, sin(vSpot.y) * 1.3, flow) + uSeed + vSpot.z * 3.7;
  float broad = wnNoise(q * vec3(0.9, 0.9, 0.55)).x;
  float fine = wnNoise(q * vec3(2.3, 2.3, 0.9) + broad * 0.5).x;
  float thread = wnNoise(q * vec3(5.3, 5.3, 1.3) + fine * 0.4).x;
  float gas = clamp(0.5 + 0.6 * broad + 0.5 * fine + 0.35 * thread, 0.0, 1.6);
  gas *= gas * pow(face, 1.6);
  // It leaves the star without an edge, and a ship inside it can still see.
  // By the way and not by the time: it is slow at first, and would be whole after a few steps.
  gas *= smoothstep(-0.05, 0.4, vAlong) * smoothstep(0.01 * uSpan, 0.09 * uSpan, away);
  gas *= 1.0 - uMelts * smoothstep(0.8, 1.0, share);
  vec3 color = mix(uCool, uHotter, smoothstep(0.4, 1.0, share)) * (1.6 + 3.0 * share * share);
  outColor = vec4(color * gas, 0.32 * min(gas, 1.0));
}
