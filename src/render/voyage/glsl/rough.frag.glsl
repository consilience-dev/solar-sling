// One slice of a block of rough ground: three sizes of it in one, so that one look gives all three. It repeats every way.
// The slope in x, y and z and then the height. With CRAGS the noise is folded into edges, as rock breaks.
precision highp float;
precision highp int;
uniform float uSlice;
in vec2 vAt;
out vec4 outColor;

vec3 lean(ivec3 p, int cells, int salt) {
  uvec3 q = uvec3((p % cells + cells) % cells) + uint(salt) * 131u;
  q *= uvec3(1597334673u, 3812015801u, 2798796415u);
  uint n = (q.x ^ q.y ^ q.z) * 1597334673u;
  n ^= n >> 15u;
  n *= 2246822519u;
  n ^= n >> 13u;
  float z = float(n & 0xffffu) / 32767.5 - 1.0;
  float a = float(n >> 16u) / 65535.0 * 6.2831853;
  return vec3(sqrt(1.0 - z * z) * vec2(cos(a), sin(a)), z);
}
// Noise about 0 in x, and its slope.
vec4 noise(vec3 p, int cells, int salt) {
  ivec3 i = ivec3(floor(p));
  vec3 f = p - vec3(i);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec3 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  vec4 sum = vec4(0.0);
  for (int c = 0; c < 8; c++) {
    ivec3 o = ivec3(c & 1, (c >> 1) & 1, c >> 2);
    vec3 on = vec3(o);
    vec3 g = lean(i + o, cells, salt);
    float d = dot(g, f - on);
    vec3 w = mix(1.0 - u, u, on);
    vec3 dw = du * (2.0 * on - 1.0);
    float all = w.x * w.y * w.z;
    sum += vec4(d * all, g * all + d * vec3(dw.x * w.y * w.z, w.x * dw.y * w.z, w.x * w.y * dw.z));
  }
  return sum * 1.7;
}
void main() {
  vec3 p = vec3(vAt, uSlice);
  const int CELLS[3] = int[3](5, 11, 23);
  vec4 sum = vec4(0.0);
  for (int k = 0; k < 3; k++) {
    vec4 g = noise(p * float(CELLS[k]), CELLS[k], k) * 0.6;
#ifdef CRAGS
    float side = g.x < 0.0 ? -1.0 : 1.0;
    g = vec4(0.34 - 1.6 * abs(g.x), -1.6 * side * g.yzw);
#endif
    sum += g;
  }
  outColor = clamp(vec4(sum.yzw / 9.0, sum.x / 3.0) + 0.5, 0.0, 1.0);
}
