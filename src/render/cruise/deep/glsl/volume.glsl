// Noise read from the block that volume.frag.glsl fills: one look-up where working it out takes hundreds of steps.
uniform highp sampler3D uNoise;
// With the bends between texels rounded off, for the large shapes that a picture magnifies.
vec4 grad(vec3 p) {
  vec3 t = p * (float(SIZE) / float(CELLS)) - 0.5;
  vec3 i = floor(t), f = t - i;
  // A cubic B-spline out of eight linear samples would cost eight; a Hermite step costs one and hides the creases.
  f = mix(f, f * f * (3.0 - 2.0 * f), 0.5);
  return textureLod(uNoise, (i + f + 0.5) / float(SIZE), 0.0);
}
float n1(vec3 p) { return textureLod(uNoise, p / float(CELLS), 0.0).w; }
// Turns each octave, so that the repeats of the block never line up.
const mat3 TURN = mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);
float fbm(vec3 p, int many) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < many; i++) { s += a * (i < 2 ? grad(p).w : n1(p)); p = TURN * p * 2.03 + 11.7; a *= 0.52; }
  return s;
}
float ridge(vec3 p, int many) {
  float s = 0.0, a = 0.5, w = 1.0;
  for (int i = 0; i < many; i++) {
    float v = max(1.0 - abs(i < 2 ? grad(p).w : n1(p)) * 1.9, 0.0);
    v *= v * w; w = clamp(v * 1.7, 0.0, 1.0);
    s += a * v; p = TURN * p * 2.07 + 5.3; a *= 0.52;
  }
  return s;
}
