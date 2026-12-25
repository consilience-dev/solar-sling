// What the shaders of a star share. The place on a ball of a point of one side of a cube, from -1 to 1 both ways.
vec3 wayOf(vec2 a, int side) {
  if (side == 0) return vec3(1.0, -a.y, -a.x);
  if (side == 1) return vec3(-1.0, -a.y, a.x);
  if (side == 2) return vec3(a.x, 1.0, a.y);
  if (side == 3) return vec3(a.x, -1.0, -a.y);
  if (side == 4) return vec3(a.x, -a.y, 1.0);
  return vec3(-a.x, -a.y, -1.0);
}
#ifndef NO_GRAIN
// Two grains in one read, the second twice as fine.
vec2 grainT(vec3 p, float wide) { return textureLod(uGrain, p / 32.0, log2(max(wide * 4.0, 0.001))).rg * 2.0 - 1.0; }
#endif
