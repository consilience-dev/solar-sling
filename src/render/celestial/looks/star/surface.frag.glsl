precision highp float;
precision highp int;
#include <relativity>
#include <world_noise>
#include <celestial_star_body>

uniform vec3 uToMiddle;
uniform mat3 uToGround;  // world to the star's own axes, pole on +z
uniform float uPixel;
uniform vec3 uSeed;
uniform float uClock;
uniform vec3 uCool;
uniform vec3 uBase;
uniform vec3 uHot;
uniform vec3 uRim;
uniform float uLight;
uniform highp sampler3D uCellNoise;
uniform float uWhite;     // how far it is too bright to have a colour of its own
uniform vec3 uBare;       // what it looks like there
uniform float uCells;     // of its boiling gas, across a radius
uniform float uContrast;
uniform float uBroad;     // how uneven it is over large parts
uniform float uSpots;
uniform float uLimb;
uniform float uBands;
uniform vec4 uStruck;     // where a stream of gas hits it (unit, world), and how hard

#ifdef TIDE
uniform float uRadius;
uniform mat4 uToScreen;
#endif

in vec3 vRay;
out vec4 outColor;

vec3 ramp(float h) {
  return h < 0.5 ? mix(uCool, uBase, smoothstep(0.0, 0.5, h)) : mix(uBase, uHot, smoothstep(0.5, 1.0, h));
}

// Bright cells of rising gas, each with its own heat, split by thin cool lanes where it sinks. They are born and die in
// place: two sets fade in turn while they grow, so nothing slides over the star.
float boil(vec3 p, float freq, float foot, float rate) {
  float seen = wnSeen(freq * 0.55, foot);
  if (seen <= 0.0) return 0.0;
  float sum = 0.0;
  for (int i = 0; i < 2; i++) {
    float phase = uClock * rate + 0.5 * float(i);
    float age = fract(phase);
    vec3 q = p * freq * (1.06 - 0.12 * age) + uSeed + vec3(3.1, 1.7, 2.3) * floor(phase) + 0.37 * float(i);
    vec3 c = textureLod(uCellNoise, q / CELLS_ACROSS, 0.0).rgb;
    float cell = smoothstep(0.0, 0.3, c.r) * (0.5 + 0.55 * c.b) + 0.28 * (0.55 - c.g);
    sum += cell * (1.0 - abs(2.0 * age - 1.0));
  }
  return seen * (sum - 0.62) * 1.5;
}

void main() {
  vec3 ray = normalize(vRay);
  Meet m = meetStar(-uToMiddle, ray);
  float pixel = max(m.way, 0.0) * uPixel;
  float cover = m.isHit ? 1.0 : clamp(0.5 - m.gap / max(pixel, 1e-6), 0.0, 1.0) * 2.0;
  cover = min(cover, 1.0) * min(1.0, 3.1416 / (pixel * pixel));
  if (cover <= 0.0) discard;
  float mu = clamp(dot(m.out1, -ray), 0.0, 1.0);
  float foot = pixel / pow(max(mu, 0.04), 0.7);
  vec3 p = uToGround * normalize(m.at);

  float heat;
  if (uBands > 0.0) {
    // Clouds in belts, with the hot inside glowing through where they are thin.
    vec3 q = wnDrift(p, 2.2, 0.13);
    q = wnDrift(q, 7.0, 0.035);
    float belts = sin(q.z * 15.0 + 2.0 * wnNoise(vec3(q.z * 3.0, 0.0, 0.0) + uSeed).x);
    vec4 fine = wnLayers(q * vec3(1.0, 1.0, 3.2) + vec3(uClock * 0.004, 0.0, 0.0) + uSeed, 3.0, 7, 0.62, foot);
    float gaps = smoothstep(0.15, 1.0, fine.x + 0.35 * belts);
    heat = 0.22 + 0.13 * belts + 0.12 * fine.x + 0.65 * gaps * gaps;
  } else {
    vec3 q = wnDrift(p, 1.7, 0.16);
    vec4 big = wnLayers(q + uSeed, 1.5, 3, 0.55, foot);
    vec3 fine = wnDrift(q, uCells * 0.35, 0.28 / uCells);
    float cells = boil(fine, uCells, foot, 0.05);
    float little = boil(fine, uCells * 3.7, foot, 0.09);
    float dust = boil(q, uCells * 13.0, foot, 0.16);
    heat = 0.56 + uBroad * 0.3 * big.x + uContrast * (0.62 * cells + 0.42 * little + 0.3 * dust);
    if (uSpots > 0.0) {
      // Spots sit in two belts either side of the middle, in groups, each dark in the middle and combed at its edge.
      float belt = exp(-pow((abs(p.z) - 0.36) / 0.2, 2.0));
      vec4 field = wnLayers(q * 1.1 + uSeed.yzx, 3.1, 4, 0.55, foot);
      float dark = field.x + 0.34 * belt + 0.16 * cells;
      float at = mix(1.35, 0.72, uSpots);
      float half1 = smoothstep(at, at + 0.12, dark);
      float full = smoothstep(at + 0.13, at + 0.24, dark);
      float bright = smoothstep(at - 0.5, at, dark) * (1.0 - half1);
      heat += 0.24 * bright * (0.5 + cells + little);
      heat *= 1.0 - 0.45 * half1 - 0.4 * full;
    }
  }

  // A star shines as the pull at its surface: where it is drawn out it is cooler (von Zeipel).
#ifdef TIDE
  float cooled = pow(clamp(m.pull, 0.02, 1.6), 0.25);
  heat *= mix(0.25, 1.0, clamp((cooled - 0.45) / 0.55, 0.0, 1.15));
#endif
  // Even the coolest gas has cells in it.
  if (heat < 0.3) heat = 0.3 * exp((heat - 0.3) / 0.4);
  float limb = pow(max(mu, 1e-3), uLimb);
  heat = clamp(heat * (0.42 + 0.66 * limb), 0.0, 1.2);
  vec3 color = ramp(heat) * uLight * (0.1 + 1.25 * heat * heat) * (0.35 + 0.65 * limb);
  color = mix(color, uRim * max(color.r, max(color.g, color.b)), 0.7 * pow(1.0 - mu, 2.2));
  // Too bright for a colour in the middle, and deep in colour, not dark, at the edge.
  float bare = uWhite * smoothstep(0.1, 0.8, mu) * mix(1.0, smoothstep(0.25, 0.75, heat), 1.3 - uWhite);
  color = mix(color, uBare * uLight * (0.5 + 0.8 * heat), bare);
  color = mix(color, uRim * uLight, min(1.0, 1.5 * uWhite) * pow(1.0 - mu, 2.0));

  if (uStruck.w > 0.0) {
    float off = length(normalize(m.at) - uStruck.xyz);
    float flare = 0.75 + 0.5 * wnNoise(p * 9.0 + vec3(0.0, 0.0, uClock * 1.3)).x;
    color += uStruck.w * flare * (vec3(5.0, 6.0, 8.0) * exp(-off * off * 60.0) + vec3(0.9, 1.3, 2.4) * exp(-off * 5.0));
  }
#ifdef TIDE
  // Its true place, not that of a ball, so that gas and the other star go into it where they should.
  vec4 place = uToScreen * vec4(cameraPosition + ray * m.way * uRadius, 1.0);
  gl_FragDepth = clamp(0.5 + 0.5 * place.z / place.w, 0.0, 1.0);
#endif
  outColor = vec4(color * cover, cover);
}
