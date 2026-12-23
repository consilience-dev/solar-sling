// Hashes, value and simplex noise, fbm, ridged fbm, domain warp and voronoi. Static: animate by moving p.
// Rough ranges: hash and value noise 0..1, snoise -1..1, fbm 0..1, ridgedFbm 0..1.

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

float hash21(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

vec2 hash22(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}

vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}

float valueNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = p - i;
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 o = vec2(0.0, 1.0);
  vec4 near = vec4(hash31(i), hash31(i + o.yxx), hash31(i + o.xyx), hash31(i + o.yyx));
  vec4 far = vec4(hash31(i + o.xxy), hash31(i + o.yxy), hash31(i + o.xyy), hash31(i + o.yyy));
  vec4 z = mix(near, far, f.z);
  vec2 y = mix(z.xy, z.zw, f.y);
  return mix(y.x, y.y, f.x);
}

float simplexCorner(vec2 cell, vec2 d) {
  float angle = 6.28318530718 * hash21(cell);
  float w = max(0.5 - dot(d, d), 0.0);
  w *= w;
  return w * w * dot(vec2(cos(angle), sin(angle)), d);
}

float snoise(vec2 p) {
  const float SKEW = 0.36602540378;
  const float UNSKEW = 0.2113248654;
  vec2 i = floor(p + (p.x + p.y) * SKEW);
  vec2 a = p - i + (i.x + i.y) * UNSKEW;
  vec2 o = a.x > a.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  float n = simplexCorner(i, a);
  n += simplexCorner(i + o, a - o + UNSKEW);
  n += simplexCorner(i + 1.0, a - 1.0 + 2.0 * UNSKEW);
  return 99.0 * n;
}

float simplexCorner(vec3 cell, vec3 d) {
  vec3 h = hash33(cell);
  float z = 2.0 * h.x - 1.0;
  float angle = 6.28318530718 * h.y;
  vec3 g = vec3(sqrt(max(0.0, 1.0 - z * z)) * vec2(cos(angle), sin(angle)), z);
  float w = max(0.5 - dot(d, d), 0.0);
  w *= w;
  return w * w * dot(g, d);
}

float snoise(vec3 p) {
  vec3 i = floor(p + (p.x + p.y + p.z) / 3.0);
  vec3 a = p - i + (i.x + i.y + i.z) / 6.0;
  vec3 g = step(a.yzx, a.xyz);
  vec3 l = 1.0 - g;
  vec3 o1 = min(g, l.zxy);
  vec3 o2 = max(g, l.zxy);
  float n = simplexCorner(i, a);
  n += simplexCorner(i + o1, a - o1 + 1.0 / 6.0);
  n += simplexCorner(i + o2, a - o2 + 1.0 / 3.0);
  n += simplexCorner(i + 1.0, a - 0.5);
  return 76.0 * n;
}

// Each octave is rotated so the lattice never lines up and shows as a grid.
const mat2 FBM_ROT2 = mat2(0.8, 0.6, -0.6, 0.8);
const mat3 FBM_ROT3 = mat3(0.0, 0.8, 0.6, -0.8, 0.36, -0.48, -0.6, -0.48, 0.64);

float fbm(vec2 p, int octaves) {
  float sum = 0.0;
  float amp = 0.5;
  float total = 0.0;
  for (int i = 0; i < octaves; i++) {
    sum += amp * snoise(p);
    total += amp;
    p = FBM_ROT2 * p * 2.03 + 17.3;
    amp *= 0.5;
  }
  return 0.5 + 0.5 * sum / total;
}

float fbm(vec3 p, int octaves) {
  float sum = 0.0;
  float amp = 0.5;
  float total = 0.0;
  for (int i = 0; i < octaves; i++) {
    sum += amp * snoise(p);
    total += amp;
    p = FBM_ROT3 * p * 2.03 + 17.3;
    amp *= 0.5;
  }
  return 0.5 + 0.5 * sum / total;
}

/** Sharp bright ridges. Good for ribbons, lightning and filaments. */
float ridgedFbm(vec2 p, int octaves) {
  float sum = 0.0;
  float amp = 0.5;
  float total = 0.0;
  float carry = 1.0;
  for (int i = 0; i < octaves; i++) {
    float r = 1.0 - abs(snoise(p));
    r *= r;
    sum += amp * r * carry;
    total += amp;
    carry = clamp(r * 1.6, 0.0, 1.0);
    p = FBM_ROT2 * p * 2.07 + 31.7;
    amp *= 0.5;
  }
  return sum / total;
}

float ridgedFbm(vec3 p, int octaves) {
  float sum = 0.0;
  float amp = 0.5;
  float total = 0.0;
  float carry = 1.0;
  for (int i = 0; i < octaves; i++) {
    float r = 1.0 - abs(snoise(p));
    r *= r;
    sum += amp * r * carry;
    total += amp;
    carry = clamp(r * 1.6, 0.0, 1.0);
    p = FBM_ROT3 * p * 2.07 + 31.7;
    amp *= 0.5;
  }
  return sum / total;
}

/** Returns p pushed around by fbm. Feed the result to fbm or ridgedFbm for marbled, painted ribbons. */
vec2 domainWarp(vec2 p, float amount, int octaves) {
  vec2 q = vec2(fbm(p + 3.1, octaves), fbm(p + vec2(9.2, 27.8), octaves)) - 0.5;
  return p + 2.0 * amount * q;
}

vec3 domainWarp(vec3 p, float amount, int octaves) {
  vec3 q = vec3(fbm(p + 3.1, octaves), fbm(p + vec3(9.2, 27.8, 4.4), octaves), fbm(p + vec3(51.3, 7.7, 19.6), octaves)) - 0.5;
  return p + 2.0 * amount * q;
}

/** x = distance to the nearest point, y = distance to the second nearest, z = random id of the cell, 0..1. */
vec3 voronoi(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = p - cell;
  vec3 best = vec3(8.0, 8.0, 0.0);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(x, y);
      vec2 d = o + hash22(cell + o) - f;
      float dist = dot(d, d);
      if (dist < best.x) best = vec3(dist, best.x, hash21(cell + o + 71.7));
      else if (dist < best.y) best.y = dist;
    }
  }
  return vec3(sqrt(best.xy), best.z);
}

vec3 voronoi(vec3 p) {
  vec3 cell = floor(p);
  vec3 f = p - cell;
  vec3 best = vec3(8.0, 8.0, 0.0);
  for (int z = -1; z <= 1; z++) {
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec3 o = vec3(x, y, z);
        vec3 d = o + hash33(cell + o) - f;
        float dist = dot(d, d);
        if (dist < best.x) best = vec3(dist, best.x, hash31(cell + o + 71.7));
        else if (dist < best.y) best.y = dist;
      }
    }
  }
  return vec3(sqrt(best.xy), best.z);
}
