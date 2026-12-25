// Noise that the studies share.
vec3 hash3(vec3 p) {
  uvec3 v = uvec3(ivec3(p) + 100000) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3(v) * (2.0 / 4294967295.0) - 1.0;
}
// Smooth noise and its slope.
vec4 grad(vec3 x) {
  vec3 i = floor(x), w = fract(x);
  vec3 u = w * w * w * (w * (w * 6.0 - 15.0) + 10.0), du = 30.0 * w * w * (w * (w - 2.0) + 1.0);
  vec3 ga = hash3(i), gb = hash3(i + vec3(1, 0, 0)), gc = hash3(i + vec3(0, 1, 0)), gd = hash3(i + vec3(1, 1, 0));
  vec3 ge = hash3(i + vec3(0, 0, 1)), gf = hash3(i + vec3(1, 0, 1)), gg = hash3(i + vec3(0, 1, 1)), gh = hash3(i + 1.0);
  float va = dot(ga, w), vb = dot(gb, w - vec3(1, 0, 0)), vc = dot(gc, w - vec3(0, 1, 0)), vd = dot(gd, w - vec3(1, 1, 0));
  float ve = dot(ge, w - vec3(0, 0, 1)), vf = dot(gf, w - vec3(1, 0, 1)), vg = dot(gg, w - vec3(0, 1, 1)), vh = dot(gh, w - 1.0);
  float k4 = va - vb - vc + vd, k5 = va - vc - ve + vg, k6 = va - vb - ve + vf, k7 = -va + vb + vc - vd + ve - vf - vg + vh;
  float v = va + u.x * (vb - va) + u.y * (vc - va) + u.z * (ve - va) + u.x * u.y * k4 + u.y * u.z * k5 + u.z * u.x * k6 + u.x * u.y * u.z * k7;
  vec3 d = ga + u.x * (gb - ga) + u.y * (gc - ga) + u.z * (ge - ga) + u.x * u.y * (ga - gb - gc + gd) + u.y * u.z * (ga - gc - ge + gg) + u.z * u.x * (ga - gb - ge + gf) + u.x * u.y * u.z * (-ga + gb + gc - gd + ge - gf - gg + gh)
    + du * (vec3(vb, vc, ve) - va + u.yzx * vec3(k4, k5, k6) + u.zxy * vec3(k6, k4, k5) + u.yzx * u.zxy * k7);
  return vec4(d, v);
}
float n1(vec3 p) { return grad(p).w; }
float fbm(vec3 p, int many) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < many; i++) { s += a * n1(p); p = p * 2.03 + 11.7; a *= 0.52; }
  return s;
}
float ridge(vec3 p, int many) {
  float s = 0.0, a = 0.5, w = 1.0;
  for (int i = 0; i < many; i++) {
    float v = 1.0 - abs(n1(p)) * 1.9; v = max(v, 0.0); v *= v * w; w = clamp(v * 1.7, 0.0, 1.0);
    s += a * v; p = p * 2.07 + 5.3; a *= 0.52;
  }
  return s;
}
// Stars: a hash for each cell of the sky, so that each one is a point and not a blot.
vec3 stars(vec3 d, float freq, float share, float size) {
  vec3 a = abs(d);
  vec2 uv = a.z > max(a.x, a.y) ? d.xy / d.z : a.x > a.y ? d.yz / d.x : d.xz / d.y;
  float side = a.z > max(a.x, a.y) ? 1.0 : a.x > a.y ? 2.0 : 3.0;
  vec3 sum = vec3(0.0);
  vec2 g = uv * freq, i = floor(g);
  vec3 h = 0.5 + 0.5 * hash3(vec3(i, side * 71.0 + freq));
  if (h.z > share) return sum;
  vec3 k = 0.5 + 0.5 * hash3(vec3(i + 311.0, side));
  float r = length(g - i - 0.2 - 0.6 * h.xy);
  float bright = pow(k.x, 7.0) * 7.0 + 0.25;
  vec3 tint = mix(vec3(1.0, 0.72, 0.48), vec3(0.62, 0.78, 1.0), k.y);
  return tint * bright * exp(-r * r / (size * size * (1.0 + 0.4 * bright)));
}

// The far sky: points of light and a thin veil in threads.
vec3 farSky(vec3 d) {
  vec3 sky = vec3(0.006, 0.010, 0.030);
  sky += stars(d, 170.0, 0.12, 0.07) * 0.7 + stars(d, 420.0, 0.3 * smoothstep(-0.3, 0.5, n1(d * 3.0)), 0.12) * 0.2 + stars(d, 45.0, 0.07, 0.03) * 2.5;
  // A thin veil behind everything, in threads.
  float veil = ridge(d * 2.6 + 0.5 * grad(d * 3.0).xyz + 4.0, 8) * smoothstep(-0.25, 0.4, n1(d * 1.5 + 2.0));
  sky += veil * veil * mix(vec3(0.02, 0.10, 0.22), vec3(0.24, 0.04, 0.12), smoothstep(-0.3, 0.3, n1(d * 2.0 + 9.0)));
  return sky;
}
