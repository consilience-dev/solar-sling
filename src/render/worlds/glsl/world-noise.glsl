uniform highp sampler3D uWorldNoise;

const mat3 WN_TURN = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);

// x = value, about -1 to 1. yzw = its slope. One cell is 1 long.
vec4 wnNoise(vec3 q) { return textureLod(uWorldNoise, q / NOISE_CELLS, 0.0); }

// How much of a layer with this many cells per radius a pixel of this size can show. Layers come in by this as the eye
// closes in, a little at a time, so nothing ever pops and nothing shimmers.
float wnSeen(float freq, float foot) { return 1.0 - smoothstep(0.18, 0.50, freq * foot); }

// Layers of noise, each about twice as fine as the last. `foot` is the size of a pixel on the ground, in radii.
vec4 wnLayers(vec3 p, float freq, int count, float gain, float foot) {
  vec4 sum = vec4(0.0);
  float amp = 1.0;
  mat3 turn = mat3(1.0);
  for (int i = 0; i < count; i++) {
    float seen = wnSeen(freq, foot);
    if (seen <= 0.0) break;
    vec4 n = wnNoise(turn * p * freq + float(i) * 1.73);
    sum += amp * seen * vec4(n.x, (n.yzw * turn) * freq);
    amp *= gain;
    freq *= 2.03;
    turn = WN_TURN * turn;
  }
  return sum;
}

vec3 wnHash(vec3 cell) {
  uvec3 v = uvec3(ivec3(cell) + 4096) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3(v & 0xffffffu) / 16777215.0;
}

// Turns the ground round a place, most at its middle: weather and storms curl there.
vec3 wnCurl(vec3 p, vec3 c, float size, float turn) {
  float d = length(p - c) / size;
  float a = turn * exp(-d * d * 2.0);
  return p * cos(a) + cross(c, p) * sin(a) + c * dot(c, p) * (1.0 - cos(a));
}

// Moves a place about by up to `amount`. `amount * freq` below about 0.2 bends shapes without combing them into fur.
vec3 wnDrift(vec3 p, float freq, float amount) {
  vec3 q = p * freq;
  return p + amount * vec3(wnNoise(q).x, wnNoise(q + 2.7).x, wnNoise(q.yzx + 5.1).x);
}
