precision highp float;
precision highp int;
#include <relativity>
#include <world_noise>

uniform float uClock;
uniform float uFlow;
uniform vec2 uEdges;    // of the disc
uniform vec3 uCool;
uniform vec3 uHotter;
uniform vec3 uSeed;
uniform vec3 uStrike;   // where the stream runs into its edge (unit), and the taker's share of the mass
uniform float uSpan;

in vec3 vAt;
in float vLayer;
in vec3 vWorld;
out vec4 outColor;

float gasAt(float r, float angle, float t) {
  float at = angle - t;
  vec3 q = vec3(cos(at), sin(at), 0.0);
  float broad = wnNoise(q * 1.9 + vec3(0.0, 0.0, r * 26.0) + uSeed).x;
  float fine = wnNoise(q * 3.1 + vec3(0.0, 0.0, r * 75.0 + broad) + uSeed.zxy).x;
  float hair = wnNoise(q * 4.7 + vec3(0.0, 0.0, r * 110.0) + uSeed.yzx).x;
  return clamp(0.55 + 0.5 * broad + 0.5 * fine + 0.35 * hair, 0.05, 1.8);
}

void main() {
  float r = length(vAt.xy);
  float x = (r - uEdges.x) / (uEdges.y - uEdges.x);
  if (x < 0.0 || x > 1.0) discard;
  float angle = atan(vAt.y, vAt.x);
  // Inner gas laps outer gas. Two copies that wind up and fade in turn keep the pattern from getting too fine.
  float rate = sqrt(uStrike.z / (r * r * r)) * uFlow;
  const float WIND = 26.0;
  float gas = 0.0;
  for (int i = 0; i < 2; i++) {
    float phase = uClock / WIND + 0.5 * float(i);
    float age = fract(phase);
    gas += gasAt(r, angle + 2.4 * floor(phase) + float(i), rate * (age - 0.5) * WIND) * (1.0 - abs(2.0 * age - 1.0));
  }
  // The other star's pull raises two arms that wind inward.
  float arms = 0.5 + 0.5 * cos(2.0 * angle + 9.0 * log(r / uEdges.y));
  float strike = length(normalize(vAt.xy) - uStrike.xy);
  float lee = mod(atan(vAt.y, vAt.x) - atan(uStrike.y, uStrike.x) + 6.2831853, 6.2831853);
  float hit = exp(-strike * strike * 26.0) * smoothstep(0.55, 0.95, x) + 0.55 * exp(-lee * 1.7) * smoothstep(0.6, 0.98, x);
  float hot = pow(uEdges.x / r, 0.75);
  float warm = clamp(1.3 * hot + 0.8 * hit + 0.22 * (gas - 0.7), 0.0, 1.0);
  vec3 color = mix(uCool * vec3(1.0, 0.8, 0.5), vec3(1.0, 0.42, 0.1), smoothstep(0.0, 0.4, warm));
  color = mix(color, uHotter, smoothstep(0.3, 0.95, warm));
  float light = (1.3 + 9.0 * hot * hot) * gas * gas * gas * mix(0.55, 1.35, arms * smoothstep(0.1, 0.6, x)) + 5.0 * hit * gas;
  float edge = smoothstep(0.0, 0.03, x) * (1.0 - smoothstep(0.82, 1.0, x + 0.12 * (gas - 0.8)));
  vec3 toEye = normalize(cameraPosition - vWorld);
  float thick = exp(-vLayer * vLayer * 2.2);
  float cover = clamp(0.62 * gas * edge * thick, 0.0, 0.92);
  cover *= smoothstep(0.004 * uSpan, 0.05 * uSpan, distance(cameraPosition, vWorld));
  outColor = vec4(color * light * cover, cover);
}
