// Random numbers in 0..1 for a cell.
vec4 hash4(ivec3 c) {
  uvec4 v = uvec4(uvec3(c + 32768), uint(c.x * 31 + c.y * 17 + c.z * 7 + 99991)) * 1664525u + 1013904223u;
  v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
  v ^= v >> 16u;
  v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
  return vec4(v) * (1.0 / 4294967295.0);
}
