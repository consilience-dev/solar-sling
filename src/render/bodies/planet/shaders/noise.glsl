// Gradient noise with analytic derivatives, so bump normals cost nothing extra.
// Everything is prefixed pn* to stay clear of the shared <noise> chunk.

uvec3 pnHash(ivec3 cell) {
  uvec3 v = uvec3(cell) * 1664525u + 1013904223u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  return v;
}

vec3 pnHash3(ivec3 cell) {
  return vec3(pnHash(cell) >> 8u) * (1.0 / 16777216.0);
}

// x = value in about [-1, 1], yzw = gradient.
vec4 pnNoise(vec3 x) {
  vec3 fl = floor(x);
  ivec3 i = ivec3(fl);
  vec3 w = x - fl;
  vec3 u = w * w * w * (w * (w * 6.0 - 15.0) + 10.0);
  vec3 du = 30.0 * w * w * (w * (w - 2.0) + 1.0);

  vec3 ga = pnHash3(i) * 2.0 - 1.0;
  vec3 gb = pnHash3(i + ivec3(1, 0, 0)) * 2.0 - 1.0;
  vec3 gc = pnHash3(i + ivec3(0, 1, 0)) * 2.0 - 1.0;
  vec3 gd = pnHash3(i + ivec3(1, 1, 0)) * 2.0 - 1.0;
  vec3 ge = pnHash3(i + ivec3(0, 0, 1)) * 2.0 - 1.0;
  vec3 gf = pnHash3(i + ivec3(1, 0, 1)) * 2.0 - 1.0;
  vec3 gg = pnHash3(i + ivec3(0, 1, 1)) * 2.0 - 1.0;
  vec3 gh = pnHash3(i + ivec3(1, 1, 1)) * 2.0 - 1.0;

  float va = dot(ga, w);
  float vb = dot(gb, w - vec3(1, 0, 0));
  float vc = dot(gc, w - vec3(0, 1, 0));
  float vd = dot(gd, w - vec3(1, 1, 0));
  float ve = dot(ge, w - vec3(0, 0, 1));
  float vf = dot(gf, w - vec3(1, 0, 1));
  float vg = dot(gg, w - vec3(0, 1, 1));
  float vh = dot(gh, w - vec3(1, 1, 1));

  float k1 = vb - va;
  float k2 = vc - va;
  float k3 = ve - va;
  float k4 = va - vb - vc + vd;
  float k5 = va - vc - ve + vg;
  float k6 = va - vb - ve + vf;
  float k7 = -va + vb + vc - vd + ve - vf - vg + vh;

  float value = va + u.x * k1 + u.y * k2 + u.z * k3 + u.x * u.y * k4 + u.y * u.z * k5 +
                u.z * u.x * k6 + u.x * u.y * u.z * k7;
  vec3 grad = ga + u.x * (gb - ga) + u.y * (gc - ga) + u.z * (ge - ga) +
              u.x * u.y * (ga - gb - gc + gd) + u.y * u.z * (ga - gc - ge + gg) +
              u.z * u.x * (ga - gb - ge + gf) +
              u.x * u.y * u.z * (-ga + gb + gc - gd + ge - gf - gg + gh) +
              du * (vec3(k1, k2, k3) + u.yzx * vec3(k4, k5, k6) + u.zxy * vec3(k6, k4, k5) +
                    u.yzx * u.zxy * k7);
  return vec4(value, grad) * 1.35;
}

// Pixels per planet radius at the current fragment. Shaders lower it toward the limb, where detail foreshortens.
float pnDetail = 1e4;

// 1 while a feature of this frequency (cycles per planet radius) is resolved, 0 once it would alias.
float pnResolved(float freq) {
  return smoothstep(1.6, 4.5, pnDetail / freq);
}

const mat3 PN_TURN = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);

vec4 pnFbm(vec3 p, float freq, int octaves) {
  vec4 sum = vec4(0.0);
  float amp = 0.55;
  mat3 m = mat3(freq);
  for (int i = 0; i < octaves; i++) {
    vec4 n = pnNoise(m * p + float(i) * 7.31);
    float keep = amp * pnResolved(freq);
    sum += keep * vec4(n.x, transpose(m) * n.yzw);
    amp *= 0.5;
    freq *= 2.03;
    m = 2.03 * PN_TURN * m;
  }
  return sum;
}

// Thin ridges where noise of frequency freq crosses zero: cracks, canyons, lineae.
// Never thinner than about a pixel; the widened line dims instead, so it cannot break into dots.
float pnRidge(float n, float width, float freq) {
  float drawn = max(width, 2.6 * freq / pnDetail);
  return sqrt(width / drawn) * (1.0 - smoothstep(0.0, drawn, abs(n)));
}

// Soft posterise: paints tone in broad strokes with short blends between them.
float pnStrokes(float t, float steps, float softness) {
  float x = t * steps;
  float f = fract(x);
  return (floor(x) + smoothstep(0.5 - softness, 0.5 + softness, f)) / steps;
}
