// One slice of the block of noise that clouds are cut from. It repeats in every direction.
precision highp float;
precision highp int;
uniform float uSlice;
in vec2 vAt;
out vec4 outColor;

vec3 cell(ivec3 p, int period) {
  uvec3 q = uvec3((p % period + period) % period) * uvec3(1597334673u, 3812015801u, 2798796415u);
  uint n = (q.x ^ q.y ^ q.z) * 1597334673u;
  n ^= n >> 15u;
  n *= 2246822519u;
  n ^= n >> 13u;
  return vec3(n & 1023u, (n >> 10u) & 1023u, (n >> 20u) & 1023u) / 1023.0;
}
float waves(vec3 p, int period) {
  p *= float(period);
  ivec3 i = ivec3(floor(p));
  vec3 f = p - vec3(i);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float sum = 0.0;
  for (int c = 0; c < 8; c++) {
    ivec3 o = ivec3(c & 1, (c >> 1) & 1, c >> 2);
    vec3 w = mix(1.0 - u, u, vec3(o));
    sum += dot(cell(i + o, period) * 2.0 - 1.0, f - vec3(o)) * w.x * w.y * w.z;
  }
  return sum;
}
// Round heads beside each other: 1 in the middle of one, 0 between them.
float heads(vec3 p, int period) {
  p *= float(period);
  ivec3 i = ivec3(floor(p));
  vec3 f = p - vec3(i);
  float least = 1.0;
  for (int x = -1; x <= 1; x++)
    for (int y = -1; y <= 1; y++)
      for (int z = -1; z <= 1; z++) {
        ivec3 o = ivec3(x, y, z);
        vec3 off = vec3(o) + cell(i + o, period) - f;
        least = min(least, dot(off, off));
      }
  return 1.0 - sqrt(least);
}
void main() {
  vec3 p = vec3(vAt, uSlice);
  float w = waves(p, 4) + 0.5 * waves(p, 8) + 0.25 * waves(p, 16) + 0.12 * waves(p, 32);
  float h4 = heads(p, 4);
  float h8 = heads(p, 8);
  float h16 = heads(p, 16);
  float h32 = heads(p, 32);
  float wide = clamp(0.5 + 0.55 * w + 0.45 * (0.6 * h4 + 0.3 * h8 + 0.1 * h16 - 0.45), 0.0, 1.0);
  float fine = clamp(0.62 * h8 + 0.26 * h16 + 0.12 * h32, 0.0, 1.0);
  outColor = vec4(wide, fine, clamp(0.5 + 0.8 * w, 0.0, 1.0), h16);
}
