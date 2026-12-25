// A spiral galaxy seen from straight above, once: old stars, young stars, dust, and clouds that glow red.
// Everything in it was drawn out by the turning of the disc. Large clouds live long and are wound up, small ones are
// young and still round. That is what keeps it from looking like threads of yarn.
precision highp int;
uniform float uSize;
uniform vec3 uSeed;
layout(location = 0) out vec4 outMap;
#include <deepvolume>
#include <deephash>

const float PI = 3.14159265;
const float WINDING = 4.6;

// Where the gas at p was `age` ago: the inner parts turn faster. By the logarithm, clouds are drawn out alike at every
// radius. Less of it far out leaves dark gaps across the outer arms, side by side like teeth.
vec2 unwind(vec2 p, float r, float age) {
  float a = -WINDING * age * log(r + 0.05);
  float c = cos(a), s = sin(a);
  return vec2(c * p.x + s * p.y, c * p.y - s * p.x);
}

// Clouds of all sizes, each size as old as it gets. Around 0, about -0.5 to 0.5.
float clouds(vec2 p, float r, float f, float age, int many, float keepUp, float z) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < many; i++) {
    vec2 q = unwind(p, r, age);
    s += a * grad(vec3(q * f, z + float(i) * 3.7) + uSeed).w;
    f *= 1.93; age *= 0.66; a *= keepUp;
  }
  return s;
}
float veins(vec2 p, float r, float f, float age, int many, float z) {
  float s = 0.0, a = 0.5, w = 1.0;
  for (int i = 0; i < many; i++) {
    vec2 q = unwind(p, r, age);
    float v = max(1.0 - abs(grad(vec3(q * f, z + float(i) * 5.1) + uSeed).w) * 2.1, 0.0);
    v *= v * w; w = clamp(v * 1.6, 0.0, 1.0);
    s += a * v; f *= 1.97; age *= 0.68; a *= 0.6;
  }
  return s;
}

// Knots: round points of light, a few large ones and many small. `where` is how likely one is here.
float knots(vec2 p, float f, float where, float z, float wide) {
  vec2 g = p * f;
  ivec2 c = ivec2(floor(g));
  float s = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 n = c + ivec2(x, y);
    vec4 h = hash4(ivec3(n, int(z)));
    if (h.z > where) continue;
    float r = length(g - vec2(n) - h.xy);
    float big = pow(h.w, 5.0);
    float size = wide * (0.35 + big);
    s += (0.2 + 1.6 * big) * exp(-r * r / (size * size));
  }
  return s;
}

void main() {
  vec2 p = (gl_FragCoord.xy / uSize * 2.0 - 1.0) * REACH;
  float r = length(p) + 1e-4;
  // The disc is not a perfect circle, and its arms wander.
  vec2 bend = grad(vec3(p * 1.3, 2.0) + uSeed).xy * 0.055 * smoothstep(0.05, 0.6, r) + grad(vec3(unwind(p, r, 0.25) * 4.0, 9.0) + uSeed).xy * 0.014;
  vec2 b = p + bend;
  float rb = length(b) + 1e-4;
  float turn = atan(b.y, b.x);
  float wind = log(rb + 0.02) / PITCH;
  // Two great arms that fork further out. Phase 0 is the crest, and rises across the arm outward.
  float phase = 2.0 * (wind - turn);
  float forked = 4.0 * (wind * 0.93 - turn) + 1.1;
  float x = mod(phase + PI, 2.0 * PI) - PI;
  float y = mod(forked + PI, 2.0 * PI) - PI;
  float outer = smoothstep(0.22, 0.6, r);
  float loose = clouds(p, r, 5.0, 0.55, 6, 0.62, 3.0);
  float xl = x + 1.0 * loose, yl = y + 1.9 * loose;
  // Steep on the inside, where gas piles up, and trailing off behind.
  float arm = exp(-pow(xl / (xl < 0.0 ? 0.5 : 1.05), 2.0));
  float minor = exp(-pow(yl / (yl < 0.0 ? 0.5 : 0.95), 2.0)) * outer;
  float inside = smoothstep(0.09, 0.3, r);
  float edge = 1.0 - smoothstep(0.62, 1.12, r + 0.55 * clouds(p, r, 2.3, 0.6, 4, 0.6, 21.0));
  float along = 0.55 + 1.0 * smoothstep(-0.16, 0.2, clouds(p, r, 2.6, 0.35, 3, 0.6, 31.0));
  float stream = clamp((1.25 * arm + 0.4 * minor) * along, 0.0, 1.6) * inside * edge;

  float heap = clouds(p, r, 9.0, 0.34, 7, 0.72, 41.0);
  float patchy = smoothstep(-0.24, 0.40, heap);
  float spur = veins(p, r, 5.5, 0.42, 7, 51.0);

  // Dust: a lane along the inside of each arm, feathers that run out of it, and a thin net everywhere.
  float broken = smoothstep(-0.22, 0.14, clouds(p, r, 3.4, 0.4, 4, 0.7, 81.0));
  float lane = (exp(-pow((xl + 0.70) / 0.46, 2.0)) + 0.6 * exp(-pow((yl + 0.8) / 0.5, 2.0)) * outer) * broken;
  float shred = smoothstep(-0.18, 0.26, clouds(p, r, 13.0, 0.26, 7, 0.74, 61.0));
  float feather = pow(spur, 2.2) * (0.25 + 1.0 * arm + 0.5 * minor);
  float dust = (1.25 * lane * shred * (0.35 + 1.3 * spur) + 2.0 * feather + 0.14 * shred) * smoothstep(0.03, 0.14, r) * edge;

  float young = stream * (0.30 + 1.5 * patchy * patchy * patchy) + 0.06 * patchy * inside * edge;
  // Clusters of new stars, down to points.
  float nest = clamp(stream * smoothstep(-0.05, 0.38, heap), 0.0, 1.0);
  young += nest * (1.5 * knots(b, 70.0, 0.30 * nest + 0.03, 1.0, 0.34) + 1.7 * knots(b, 170.0, 0.5 * nest, 2.0, 0.42) + 1.3 * knots(b, 390.0, 0.6 * nest, 3.0, 0.5));
  young += 0.05 * inside * edge * knots(b, 300.0, 0.25, 4.0, 0.45);
  // Red clouds sit on the crest, right behind the dust, small and in strings.
  float crest = (exp(-pow((xl + 0.16) / 0.30, 2.0)) + 0.5 * exp(-pow((yl + 0.16) / 0.3, 2.0)) * outer) * inside * edge;
  float birth = crest * smoothstep(-0.02, 0.3, clouds(p, r, 17.0, 0.12, 4, 0.7, 71.0));
  float red = knots(b, 95.0, 0.42 * birth, 5.0, 0.24) + 0.7 * knots(b, 210.0, 0.5 * birth, 6.0, 0.30) + 0.10 * birth;
  // Old stars are spread evenly, only a little denser in the arms.
  float old = 0.46 + 0.42 * arm * inside + 0.35 * heap;

  outMap = vec4(clamp(old, 0.0, 1.0), sqrt(clamp(young / YOUNG_MOST, 0.0, 1.0)), clamp(dust / DUST_MOST, 0.0, 1.0), sqrt(clamp(red / RED_MOST, 0.0, 1.0)));
  outMap += (hash4(ivec3(gl_FragCoord.xy, 9)) - 0.5) / 255.0;
}
