// Integer-hashed gradient noise: no sin(), so every GPU paints the same picture for a seed.
uvec2 pcg2(uvec2 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * 1664525u;
  v.y += v.x * 1664525u;
  v ^= v >> 16u;
  v.x += v.y * 1664525u;
  v.y += v.x * 1664525u;
  return v ^ (v >> 16u);
}

vec2 hash22(vec2 cell) {
  return vec2(pcg2(uvec2(ivec2(cell) + 65536)) >> 8u) / 16777216.0;
}

float gnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(hash22(i) * 2.0 - 1.0, f);
  float b = dot(hash22(i + vec2(1, 0)) * 2.0 - 1.0, f - vec2(1, 0));
  float c = dot(hash22(i + vec2(0, 1)) * 2.0 - 1.0, f - vec2(0, 1));
  float d = dot(hash22(i + vec2(1, 1)) * 2.0 - 1.0, f - vec2(1, 1));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

const mat2 OCTAVE = mat2(1.6, 1.2, -1.2, 1.6);

/** Roughly -1..1. */
float fbm(vec2 p, int octaves) {
  float sum = 0.0;
  float amp = 1.0;
  for (int i = 0; i < octaves; i++) {
    sum += amp * gnoise(p);
    p = OCTAVE * p + 17.3;
    amp *= 0.5;
  }
  return sum;
}

/** Puffy lobes with creases between them, roughly 0..1. */
float billow(vec2 p, int octaves) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < octaves; i++) {
    sum += amp * abs(gnoise(p)) * 2.0;
    p = OCTAVE * p + 31.7;
    amp *= 0.5;
  }
  return sum;
}
