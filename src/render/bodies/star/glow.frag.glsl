#include <star/common>
#include <star/noise>

uniform int uSeed;
uniform float uClock;
uniform float uExtent;
uniform float uCorona;       // corona reach in star radii
uniform float uCoronaGain;
uniform float uStreaks;      // 0..1 how strongly the corona breaks into rays
uniform float uHaloGain;
uniform float uGlint;
uniform float uGlintReach;   // star radii
uniform float uGlintTurn;    // rad
uniform float uProminence;   // 0..1
uniform vec3 uHalo;
uniform vec3 uFlame;         // prominence colour
uniform float uWind;         // 0..1 streaming wind shell
uniform float uDisc;         // 1 = draw the star itself here (far LOD, the sphere is hidden)
uniform float uDiscLight;

in vec2 vQ;
in vec3 vWorld;
out vec4 outColor;

const float TAU = 6.2831853;

float softLoop(vec2 q, float r, int i, float ragged) {
  vec3 h = starHash3(ivec3(i, 3, 1), uSeed);
  float life = uClock * mix(0.035, 0.07, h.y) + h.z;
  // Each loop is reborn somewhere else while it is invisible.
  vec3 k = starHash3(ivec3(i, int(floor(life)), 9), uSeed);
  float age = fract(life);
  float grow = smoothstep(0.0, 0.35, age) * smoothstep(1.0, 0.7, age);
  float a = TAU * (k.x + 0.02 * age);
  vec2 dir = vec2(cos(a), sin(a));
  if (dot(q, dir) < 0.0) return 0.0;
  float width = mix(0.07, 0.2, k.y);
  float height = mix(0.1, 0.34, k.z) * (0.55 + 0.45 * grow) * (0.5 + 0.5 * uProminence);
  vec2 e = vec2(dot(q, vec2(-dir.y, dir.x)) / width, (r - 0.985) / height);
  e.x += 0.35 * (k.y - 0.5) * e.y; // lean
  e += ragged * vec2(0.42, 0.3);
  float ring = length(e) - 1.0;
  // A hot strand with a looser one outside it, thinning toward the top.
  float foot = min(e.x * e.x, 1.0);
  float thick = 0.07 + 0.08 * foot;
  float a1 = ring / thick;
  float a2 = (ring - 0.24) / (thick * 1.7);
  float arc = exp(-a1 * a1) + 0.35 * exp(-a2 * a2);
  float veil = 0.2 * smoothstep(0.25, -0.9, ring) * smoothstep(1.1, 0.0, e.y);
  return (arc * max(0.5 + 0.6 * foot + 0.8 * ragged, 0.1) + veil) * grow * step(k.x + 0.15, 1.15 * uProminence + 0.15);
}

void main() {
  float r = length(vQ);
  if (uDisc < 0.5 && r < 0.96) discard; // the sphere covers this
  vec2 dir = vQ / max(r, 1e-4);
  float out1 = max(r - 1.0, 0.0);
  float reach = max(uCorona - 1.0, 0.05);
  // Reaches zero, with zero slope, before the edge of the quad.
  float edge = clamp(1.0 - r / uExtent, 0.0, 1.0);
  float window = edge * edge * (3.0 - 2.0 * edge);
  vec3 color = vec3(0.0);

  float rays = 1.0;
  float ragged = 0.0;
  float detail = smoothstep(8.0, 30.0, uPxRadius) * smoothstep(uCorona * 2.2, uCorona, r);
  if (detail > 0.0) {
    float turn = uClock * 0.012;
    vec2 d = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * dir;
    float broad = starNoise(vec3(d * 2.1, out1 * 0.5 - uClock * 0.05), uSeed + 61, uClock * 0.1).x;
    float thin = starNoise(vec3(d * 7.5 + broad, out1 * 1.2 - uClock * 0.12), uSeed + 73, uClock * 0.2).x;
    ragged = thin;
    rays = mix(1.0, clamp(0.75 + 0.95 * broad + 0.6 * thin, 0.05, 2.0), uStreaks * detail);
  }

  // Corona: a bright inner skin plus rays whose length varies with angle.
  float skin = exp(-out1 * 9.0);
  float body = exp(-out1 * 2.6 / (reach * (0.45 + 0.55 * rays)));
  color += uCoronaGain * (uBase * 0.5 * skin + mix(uHalo, uBase, 0.35 * body) * 0.36 * body * rays);

  // Wide halo, carries the colour far out.
  float wide = 1.0 / (1.0 + 2.2 * out1 + 2.6 * out1 * out1);
  color += uHaloGain * uHalo * wide;

#ifdef STAR_WIND
  {
    float s = log(max(r, 1.0));
    float swirl = 0.75 * s - uClock * 0.03;
    vec2 d = mat2(cos(swirl), -sin(swirl), sin(swirl), cos(swirl)) * dir;
    float flow = uClock * 0.32;
    vec4 a = starNoise(vec3(d * 2.6, s * 2.4 - flow), uSeed + 81, uClock * 0.12);
    float b = starNoise(vec3(d * 7.0 + 0.45 * a.yz, s * 4.2 - flow * 1.6 + 0.4 * a.w), uSeed + 93, uClock * 0.2).x;
    float c = starNoise(vec3(d * 17.0 + 0.6 * a.yz, s * 8.0 - flow * 2.6 + b), uSeed + 97, uClock * 0.3).x;
    float ribbon = 1.0 - smoothstep(0.0, 0.42, abs(b + 0.35 * a.x));
    float clump = clamp(0.35 + 0.8 * a.x + 0.3 * c, 0.0, 1.5);
    float fall = exp(-out1 * 1.9 / reach) * smoothstep(uCorona * 1.25, uCorona * 0.55, r);
    float rim = (r - uCorona * (0.78 + 0.1 * a.x)) / (0.13 * uCorona);
    float shell = exp(-rim * rim);
    vec3 tint = mix(uFlame, uHalo, clamp(0.5 + 0.9 * a.x + 0.4 * c, 0.0, 1.0));
    color += uWind * tint * (fall * (0.5 * clump + 1.5 * ribbon * ribbon * clump) +
                             0.4 * shell * (0.4 + ribbon) * clump);
  }
#endif

  if (uProminence > 0.0 && r < 1.6 && detail > 0.0) {
    float loops = 0.0;
    for (int i = 0; i < 7; i++) loops += softLoop(vQ, r, i, ragged);
    color += uFlame * max(loops, 0.0) * 2.4 * detail;
  }
  color *= window;

  if (uDisc > 0.5) {
    float aa = 1.2 / max(uPxRadius, 0.5);
    float disc = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, r);
    float mu = sqrt(max(1.0 - r * r, 0.0));
    color = mix(color, mix(uCool, uBase, 0.35 + 0.65 * mu) * uDiscLight * (0.45 + 0.55 * mu), disc);
  }

  if (uGlint > 0.0) {
    float c = cos(uGlintTurn), s = sin(uGlintTurn);
    vec2 g = abs(mat2(c, -s, s, c) * vQ);
    float thin = max(min(0.05, 2.2 / uPxRadius), 0.75 / max(uPxRadius, 0.5));
    vec2 taper = max(1.0 - g / uGlintReach, 0.0);
    vec2 w = thin * (0.15 + taper);
    vec2 across = exp(-(g.yx * g.yx) / (w * w));
    float spikes = across.x * pow(taper.x, 3.0) + across.y * pow(taper.y, 3.0);
    color += mix(uHalo, vec3(1.0), 0.3) * uGlint * spikes * edge;
  }

  vec3 dRest = isOrthographic ? -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2])
                              : normalize(vWorld - cameraPosition);
  outColor = vec4(color * starDoppler(dRest), 0.0);
}
