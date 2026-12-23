// Gradient noise whose lattice gradients oscillate in place, so patterns boil instead of sliding.
// `seed` selects an independent field; `phase` is the animation phase in radians.

uvec3 starHash(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}

vec3 starHash3(ivec3 cell, int seed) {
  return vec3(starHash(uvec3(cell + ivec3(seed, seed * 7, seed * 13)))) * (1.0 / 4294967295.0);
}

vec3 starGradient(ivec3 cell, int seed, float phase) {
  return sin(starHash3(cell, seed) * 6.2831853 + phase);
}

// x = value, roughly -1..1; yzw = derivative.
vec4 starNoise(vec3 p, int seed, float phase) {
  vec3 fl = floor(p);
  ivec3 i = ivec3(fl);
  vec3 f = p - fl;
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec3 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);

  vec3 g0 = starGradient(i, seed, phase);
  vec3 g1 = starGradient(i + ivec3(1, 0, 0), seed, phase);
  vec3 g2 = starGradient(i + ivec3(0, 1, 0), seed, phase);
  vec3 g3 = starGradient(i + ivec3(1, 1, 0), seed, phase);
  vec3 g4 = starGradient(i + ivec3(0, 0, 1), seed, phase);
  vec3 g5 = starGradient(i + ivec3(1, 0, 1), seed, phase);
  vec3 g6 = starGradient(i + ivec3(0, 1, 1), seed, phase);
  vec3 g7 = starGradient(i + ivec3(1, 1, 1), seed, phase);

  float v0 = dot(g0, f);
  float v1 = dot(g1, f - vec3(1, 0, 0));
  float v2 = dot(g2, f - vec3(0, 1, 0));
  float v3 = dot(g3, f - vec3(1, 1, 0));
  float v4 = dot(g4, f - vec3(0, 0, 1));
  float v5 = dot(g5, f - vec3(1, 0, 1));
  float v6 = dot(g6, f - vec3(0, 1, 1));
  float v7 = dot(g7, f - vec3(1, 1, 1));

  float a = v1 - v0, b = v2 - v0, c = v4 - v0;
  float ab = v0 - v1 - v2 + v3;
  float bc = v0 - v2 - v4 + v6;
  float ca = v0 - v1 - v4 + v5;
  float abc = -v0 + v1 + v2 - v3 + v4 - v5 - v6 + v7;

  float value = v0 + u.x * a + u.y * b + u.z * c + u.x * u.y * ab + u.y * u.z * bc +
                u.z * u.x * ca + u.x * u.y * u.z * abc;
  vec3 slope = mix(mix(mix(g0, g1, u.x), mix(g2, g3, u.x), u.y),
                   mix(mix(g4, g5, u.x), mix(g6, g7, u.x), u.y), u.z) +
               du * (vec3(a, b, c) + u.yzx * vec3(ab, bc, ca) + u.zxy * vec3(ca, ab, bc) +
                     u.yzx * u.zxy * abc);
  return vec4(value, slope);
}

// Boiling Voronoi cells. x = distance to the nearest point, y = gap to the second (0 on a lane),
// z = random value of the cell.
vec3 starCells(vec3 p, int seed, float phase) {
  vec3 fl = floor(p);
  vec3 f = p - fl;
  float d1 = 8.0, d2 = 8.0, id = 0.0;
  for (int k = 0; k < 27; k++) {
    ivec3 o = ivec3(k % 3, (k / 3) % 3, k / 9) - 1;
    vec3 h = starHash3(ivec3(fl) + o, seed);
    vec3 v = vec3(o) + 0.5 + 0.38 * sin(h * 6.2831853 + phase) - f;
    float d = dot(v, v);
    if (d < d1) { d2 = d1; d1 = d; id = h.x; }
    else if (d < d2) d2 = d;
  }
  return vec3(sqrt(d1), sqrt(d2) - sqrt(d1), id);
}
