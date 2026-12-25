// One slice of a block of smooth noise that repeats every CELLS cells: its slope, and its value.
precision highp int;
uniform float uSlice;
out vec4 outNoise;
vec3 corner(ivec3 c) {
  c = c - CELLS * (c / CELLS);
  uvec3 v = uvec3(c + 7) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3(v) * (2.0 / 4294967295.0) - 1.0;
}
void main() {
  vec3 x = vec3(gl_FragCoord.xy, uSlice + 0.5) * (float(CELLS) / float(SIZE));
  ivec3 i = ivec3(floor(x));
  vec3 w = fract(x);
  vec3 u = w * w * w * (w * (w * 6.0 - 15.0) + 10.0), du = 30.0 * w * w * (w * (w - 2.0) + 1.0);
  vec3 slope = vec3(0.0);
  float value = 0.0;
  for (int n = 0; n < 8; n++) {
    ivec3 o = ivec3(n & 1, (n >> 1) & 1, n >> 2);
    vec3 f = vec3(o), g = corner(i + o);
    vec3 b = mix(1.0 - u, u, f), db = mix(-du, du, f);
    float d = dot(g, w - f);
    value += b.x * b.y * b.z * d;
    slope += b.x * b.y * b.z * g + d * vec3(db.x * b.y * b.z, b.x * db.y * b.z, b.x * b.y * db.z);
  }
  outNoise = vec4(slope, value);
}
