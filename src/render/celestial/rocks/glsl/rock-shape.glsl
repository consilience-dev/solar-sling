// The shape of a rock: how far its surface is from the middle, for each way out. Broken faces, craters and ridges,
// as in the picture that this look comes from (study/rock.ts), and then the first of the grain.
#include <rock-face>
uniform uint uSeed;
uniform vec4 uCuts[CUTS];   // the way, and how far out the plane is
uniform vec4 uHoles[HOLES]; // the way, and how wide, radians
uniform float uDeep[HOLES];
uniform int uHoleCount;
uniform float uBroken;
uniform float uRough;

float cornerOf(ivec3 p) {
  uvec3 q = uvec3(p) * uvec3(374761393u, 668265263u, 1274126177u);
  uint h = q.x ^ q.y ^ q.z ^ uSeed;
  h = (h ^ (h >> 13)) * 1103515245u;
  return float((h ^ (h >> 16)) >> 8) / 8388608.0 - 1.0;
}
float lumps(vec3 p) {
  vec3 c = floor(p), f = p - c;
  ivec3 i = ivec3(c);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec4 near = vec4(cornerOf(i), cornerOf(i + ivec3(1, 0, 0)), cornerOf(i + ivec3(0, 1, 0)), cornerOf(i + ivec3(1, 1, 0)));
  i.z++;
  vec4 far = vec4(cornerOf(i), cornerOf(i + ivec3(1, 0, 0)), cornerOf(i + ivec3(0, 1, 0)), cornerOf(i + ivec3(1, 1, 0)));
  vec4 z = mix(near, far, f.z);
  vec2 y = mix(z.xy, z.zw, f.y);
  return mix(y.x, y.y, f.x);
}
// Each finer layer is turned against the one before it, or the squares that the noise is made of line up and show.
const mat3 TURN = mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);
struct Rock { float r; float ridge; float hollow; float edge; };

Rock rockAt(vec3 p, float grain) {
  float r = 1.06 + 0.16 * lumps(p * 1.7);
  float rag = 0.03 * lumps(p * 6.0) + 0.012 * lumps(p * 17.0);
  float edge = 9.0;
  for (int i = 0; i < CUTS; i++) {
    float d = dot(p, uCuts[i].xyz);
    if (d <= 0.2) continue;
    float cut = (uCuts[i].w + rag) / d;
    edge = min(edge, abs(cut - r));
    if (cut < r) r += (cut - r) * uBroken;
  }
  float hollow = 0.0;
  for (int i = 0; i < uHoleCount; i++) {
    float wide = uHoles[i].w;
    float d = 2.0 * asin(min(1.0, 0.5 * distance(p, uHoles[i].xyz))) / wide;
    if (d > 1.7) continue;
    float wob = d * (1.0 + 0.16 * lumps(p * 9.0 + vec3(wide * 90.0, 0, 0)));
    float bowl = wob < 1.0 ? wob * wob - 1.0 : 0.0;
    float t = (wob - 1.0) / 0.2;
    r += (bowl * uDeep[i] + 0.32 * exp(-t * t) * min(uDeep[i], LIP)) * wide;
    hollow = max(hollow, -bowl * min(1.0, wide * 9.0));
  }
  float f = 7.0, a = 0.03 * uRough, ridge = 0.0;
  vec3 q = p;
  for (int k = 0; k < 6; k++) {
    ridge += a * (0.55 - abs(lumps(q * f + vec3(float(k) * 9.0, 0, 0))));
    q = TURN * q; f *= 2.1; a *= 0.54;
  }
  r += ridge;
  if (grain > 0.0) {
    float s = 0.0;
    f = 34.0; a = 0.5;
    for (int k = 0; k < 3; k++) {
      s += a * (0.5 * abs(lumps(q * f)) + 0.25 * lumps(q * f * 1.37 + 5.0));
      q = TURN * q; f *= 2.17; a *= 0.7;
    }
    r += grain * uRough * s;
  }
  return Rock(r, ridge, hollow, edge);
}
