// Marches through a cloud of gas once and keeps it as three slabs, near to far: the light of each and what it lets through.
// Laid over each other they are the whole cloud; moved against each other they have depth.
precision highp int;
uniform vec2 uSize;       // of the picture, pixels
uniform vec2 uReach;      // half its width and height: angles, rad
uniform vec3 uSeed;
uniform vec3 uHot;        // colours of the gas: near its stars, further out, at the edge
uniform vec3 uWarm;
uniform vec3 uCool;
uniform vec3 uEmber;      // of dust that faces the stars
layout(location = 0) out vec4 outNear;
layout(location = 1) out vec4 outMid;
layout(location = 2) out vec4 outFar;
#include <deepvolume>
#include <deephash>

vec3 light;
float through;

// Eight bits, more of them for the dark; the grain hides the steps.
vec4 keep() {
  vec4 grain = hash4(ivec3(gl_FragCoord.xy, 5)) - 0.5;
  return vec4(sqrt(clamp(light / LIGHT_MOST, 0.0, 1.0)), through) + grain / 255.0;
}

#ifdef RING
const int STEPS = 84;
void cloud(vec2 q, float z) {
  vec3 lean = normalize(vec3(0.25, 0.42, 1.0));
  vec3 p = vec3(q * 2.9, z);
  float along = dot(p, lean);
  vec3 l = vec3(p.xy, p.z * 0.35);
  float across = length(p - lean * along);
  float r = length(vec2(across, along * 0.62)) * (1.0 + 0.30 * grad(l * 1.6 + 3.0 + uSeed).w + 0.10 * grad(l * 5.0 + uSeed).w);
  if (r > 1.5) return;
  vec3 w = l + 0.07 * grad(l * 3.0).xyz + 0.03 * grad(l * 9.0).xyz;
  float comb = ridge(vec3(normalize(l + 1e-4) * 6.0) + 1.1 * w + 0.16 * grad(l * 4.0).xyz + 0.05 * grad(l * 11.0).xyz + uSeed, 8);
  float knot = ridge(w * 4.0 + 3.0 + uSeed, 9);
  float shell = exp(-pow((r - 0.62) / 0.085, 2.0)) * smoothstep(1.0, 0.15, abs(along));
  float outer = exp(-pow((r - 0.92) / 0.16, 2.0)) * smoothstep(1.5, 1.35, r);
  float inner = exp(-pow(r / 0.42, 2.0));
  float share = 64.0 / float(STEPS);
  light += through * share * shell * mix(uHot, uWarm, smoothstep(0.60, 0.78, r)) * (0.01 + 1.6 * knot * knot * knot + 5.0 * pow(knot, 8.0) + 0.45 * comb * comb) * 0.105;
  light += through * share * outer * mix(uWarm * vec3(0.79, 0.46, 1.0), uCool, smoothstep(0.80, 1.05, r)) * comb * comb * comb * (0.15 + 1.9 * knot * knot) * 0.07;
  light += through * share * inner * uCool * (0.06 + 1.5 * knot * knot) * 0.034;
  through *= exp(-0.018 * share * (shell + 0.4 * outer));
}
#else
const int STEPS = 96;
const float SHARE = 56.0 / float(STEPS);
void cloud(vec2 q, float z) {
  // Gas lit from inside by a knot of young stars, with walls of dust between it and the eye.
  const vec3 sun = vec3(0.10, 0.16, 0.0);
  vec3 p = vec3(q * (1.0 - 0.18 * z) * 1.25, z);
  float edge = length(p * vec3(0.62, 0.85, 0.8));
  if (edge > 1.25 || through < 0.004) return;
  vec3 l = vec3(p.xy, p.z * 0.45) + uSeed;
  vec3 w = l + 0.30 * grad(l * 1.4 + 3.0).xyz + 0.09 * grad(l * 4.3 + 8.0).xyz + 0.02 * grad(l * 13.0).xyz;
  float to = length(p - sun);
  // A hollow round the stars, blown out by their light; its walls are the brightest.
  float hollow = smoothstep(0.16, 0.46, to + 0.35 * grad(p * 3.1 + 1.0).w);
  float body = fbm(w * 2.1 + 5.0, 8) + 0.36 - 0.72 * edge * edge;
  float thread = ridge(w * 3.0 + 2.0, 9);
  float torn = fbm(w * 1.9 + 21.0, 9) + 0.18 * thread - 0.10 + 0.10 * z;
  float near = smoothstep(1.2, 0.6, edge) * hollow;
  // Dust begins at a hard edge, as smoke against a lamp does, and thickens behind it.
  float dust = (0.4 * smoothstep(0.03, 0.08, torn) + 0.6 * smoothstep(0.05, 0.19, torn)) * near;
  float gas = pow(max(body + 0.35 * (thread - 0.45), 0.0), 1.8) * 2.2 * hollow;
  float lit = 1.0 / (0.16 + 5.0 * to * to);
  vec3 hue = mix(uHot, mix(uWarm, uCool, smoothstep(0.55, 1.15, to)), smoothstep(0.16, 0.62, to + 0.4 * grad(p * 2.0).w));
  // Bright threads on a calm glow.
  float shine = 0.04 + 2.5 * thread * thread * thread + 3.5 * pow(thread, 6.0);
  light += through * hue * gas * shine * lit * 0.096 * SHARE;
  // Where dust faces the stars its skin is lit: a thin bright rim, then the ember behind it.
  vec4 g = grad(w * 1.7 + 21.0);
  float face = clamp(0.35 - 1.1 * dot(g.xyz, normalize(p - sun)), 0.0, 1.0);
  float rim = smoothstep(0.0, 0.05, torn) * smoothstep(0.12, 0.05, torn) * near;
  light += through * (mix(hue, vec3(1.25, 0.80, 0.55), 0.25) * rim * thread * 0.17 + uEmber * dust * (1.0 - dust) * 0.10) * face * min(lit, 2.6) * (0.35 + thread) * SHARE;
  through *= exp(-(0.20 * gas + 5.5 * dust * dust) * 0.109 * SHARE);
}
#endif

void main() {
  vec2 q = tan((gl_FragCoord.xy / uSize * 2.0 - 1.0) * uReach);
  const int THIRD = STEPS / 3;
  // Each texel starts at its own depth, or the steps would show as rings.
  float start = hash4(ivec3(gl_FragCoord.xy, 3)).x;
  for (int slab = 0; slab < 3; slab++) {
    light = vec3(0.0);
    through = 1.0;
    for (int i = slab * THIRD; i < (slab + 1) * THIRD; i++) cloud(q, DEPTH * (2.0 * (float(i) + start) / float(STEPS) - 1.0));
    // Nothing may stand on the rim of the picture.
    vec2 rim = smoothstep(vec2(1.0), vec2(0.86), abs(gl_FragCoord.xy / uSize * 2.0 - 1.0));
    light *= rim.x * rim.y;
    through = mix(1.0, through, rim.x * rim.y);
    vec4 kept = keep();
    if (slab == 0) outNear = kept; else if (slab == 1) outMid = kept; else outFar = kept;
  }
}
