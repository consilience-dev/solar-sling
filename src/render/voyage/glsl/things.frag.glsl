// One slice of a block of things that stick out of the ground: stones, or the crowns of a wood. It repeats every way.
// How high a place lies on one, 0.5 to 1, or how much it lies in the shade beside it, and the slope of its side.
precision highp float;
precision highp int;
uniform float uSlice;
in vec2 vAt;
out vec4 outColor;
const int CELLS = 8;

vec4 pick(ivec3 p) {
  uvec3 q = uvec3((p % CELLS + CELLS) % CELLS) * uvec3(1597334673u, 3812015801u, 2798796415u);
  uint n = (q.x ^ q.y ^ q.z) * 1597334673u;
  n ^= n >> 15u;
  n *= 2246822519u;
  n ^= n >> 13u;
  return vec4(n & 255u, (n >> 8u) & 255u, (n >> 16u) & 255u, n >> 24u) / 255.0;
}
void main() {
  vec3 p = vec3(vAt, uSlice) * float(CELLS);
  ivec3 i = ivec3(floor(p));
  vec4 best = vec4(-1.0, 0.0, 0.0, 0.0);
  float beside = 0.0;
  for (int c = 0; c < 27; c++) {
    ivec3 o = i + ivec3(c % 3, (c / 3) % 3, c / 9) - 1;
    vec4 r = pick(o);
#ifdef CROWNS
    vec3 off = p - vec3(o) - 0.15 - 0.7 * r.xyz;
    float wide = 0.52 + 0.26 * r.w;
#else
    if (r.w > 0.42) continue;
    vec3 off = (p - vec3(o) - 0.2 - 0.6 * r.xyz) * (0.75 + 0.5 * r.yzx);
    float wide = 0.14 + 0.3 * r.x * r.x;
#endif
    float d = length(off) / wide;
    if (d < 1.0) {
      float high = sqrt(1.0 - d * d);
      if (high > best.x) best = vec4(high, off / wide / max(high, 0.35));
    } else beside = max(beside, 1.0 - smoothstep(1.0, 1.7, d));
  }
#ifndef CROWNS
  if (best.x < 0.0) best.x = -0.7 * beside;
#endif
  outColor = vec4(best.x * 0.5 + 0.5, clamp(best.yzw / 6.0 + 0.5, 0.0, 1.0));
}
