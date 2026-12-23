#include <neutronstar/common>
uniform float uExtent;
uniform float uPxRadius;   // drawn radius in pixels
uniform float uCore;
uniform float uHalo;
uniform float uFalloff;    // above 1 pulls the halo in
uniform float uWide;
uniform float uWideReach;  // where the wide glow ends
uniform float uGlint;
uniform float uGlintReach;
uniform float uGlintTurn;
uniform float uHotCaps;
uniform vec3 uBurst;       // x = flash, y = ring radius, z = ring strength
in vec2 vQ;
in vec3 vRest;
in mat3 vToMag;
out vec4 outColor;

// One thin spike along x that narrows to a point.
float spike(vec2 q, float reach) {
  float along = abs(q.x) / reach;
  float taper = max(1.0 - along, 0.0);
  float width = max(0.3 * taper * taper, 0.75 / uPxRadius);
  float across = q.y / width;
  return exp(-across * across) * taper * taper * exp(-2.2 * along);
}

float glint(vec2 q) {
  q = rotate2(uGlintTurn) * q;
  float reach = uGlintReach * (1.0 + 0.07 * sin(uClock * 5.3) + 0.05 * sin(uClock * 8.9 + 1.0));
  vec2 diagonal = rotate2(0.25 * PI) * q;
  return spike(q, reach) + spike(q.yx, reach) +
         0.16 * (spike(diagonal, 0.3 * reach) + spike(diagonal.yx, 0.3 * reach));
}

vec3 surface(float r) {
  float mu = sqrt(max(1.0 - r * r, 0.0));
  vec3 n = normalize(vToMag * vec3(vQ, mu));
  float detail = smoothstep(9.0, 26.0, uPxRadius);
  float cells = mix(0.5, fbm(n * 3.4 + vec3(uSeed, 0.0, 0.15 * uClock), 3), detail);
  float cap = smoothstep(0.82, 0.97, abs(n.z)) * uHotCaps;
  // Blended in stops, so the blue limb survives next to a centre many times brighter.
  vec3 limb = max(uBlue, 0.02) * 0.12;
  vec3 color = limb * pow(mix(uBlue, vec3(1.0), 0.7) / limb, vec3(mu));
  return uCore * color * (0.75 + 0.5 * cells + 0.8 * cap);
}

void main() {
  float r = length(vQ);
  float edge = saturate1(1.0 - r / uExtent);
  float window = edge * edge * (3.0 - 2.0 * edge);
  float beyond = max(r - 1.0, 0.0) * uFalloff;

  // Tight halo: nearly white at the limb, saturated a little further out.
  float skin = exp(-beyond * 3.2);
  float body = 1.0 / (1.0 + 1.6 * beyond + 1.5 * beyond * beyond);
  vec3 color = uHalo * (uBlue * skin * 1.9 + mix(uTint, uBlue, 0.6 * body) * body * 0.42);

  // Wide glow with slow painted wisps, so it reads as lit gas and not as fog.
  vec2 dir = vQ / max(r, 1e-3);
  float wisp = fbm(vec3(dir * 1.6 + 0.16 * vQ, uSeed + 0.07 * uClock - 0.22 * r), 3);
  float wide = saturate1(1.0 - r / uWideReach);
  color += uWide * mix(uTint, uBlue, 0.35) * wide * wide * (0.45 + 1.1 * wisp);

  if (uBurst.z > 0.001) {
    // A thin, slightly uneven shell: sharp outside, soft inside, broken into bright arcs.
    float sway = fbm(vec3(dir * 1.3, uSeed + 3.0), 2);
    float arcs = fbm(vec3(dir * 1.7 + 0.1 * vQ, uSeed + 0.3 * uBurst.y), 2);
    float at = (r - uBurst.y * (0.88 + 0.24 * sway)) / uBurst.y;
    float shell = exp(-at * at / (at > 0.0 ? 0.0012 : 0.009));
    color += uBurst.z * mix(uTint, uBlue, arcs) * shell * (0.15 + 2.6 * smoothstep(0.35, 0.75, arcs));
  }
  color *= 1.0 + 1.1 * uBurst.x;
  color *= window;

  float aa = 0.9 / uPxRadius;
  float disc = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, r);
  if (disc > 0.0) color = mix(color, surface(min(r, 1.0)), disc);
  color += uGlint * (1.0 + 0.8 * uBurst.x) * glint(vQ) * mix(uBlue, vec3(1.0), 0.5 * exp(-0.4 * beyond)) * window;

  outColor = vec4(color * nsDoppler(nsRay(vRest)), 0.0);
}
