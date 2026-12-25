// The noise of noise.glsl from a block of numbers made beforehand (volume.ts). `wide` is how much of a cell of the noise
// one pixel covers: finer grain than a pixel is averaged away.
uniform highp sampler3D uNoise;
vec4 gradT(vec3 p, float wide) { return textureLod(uNoise, p / 32.0 + 0.00390625, log2(max(wide * 4.0, 0.001))); }
float n1T(vec3 p, float wide) { return gradT(p, wide).w; }
float fbmT(vec3 p, float wide, int many) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < many; i++) { s += a * n1T(p, wide); p = p * 2.03 + 11.7; wide *= 2.03; a *= 0.52; }
  return s;
}
float ridgeT(vec3 p, float wide, int many) {
  float s = 0.0, a = 0.5, w = 1.0;
  for (int i = 0; i < many; i++) {
    float v = 1.0 - abs(n1T(p, wide)) * 1.9; v = max(v, 0.0); v *= v * w; w = clamp(v * 1.7, 0.0, 1.0);
    s += a * v; p = p * 2.07 + 5.3; wide *= 2.07; a *= 0.52;
  }
  return s;
}
// The far sky of noise.glsl, for a pixel so wide.
vec3 farSkyT(vec3 d, float wide) {
  vec3 sky = vec3(0.006, 0.010, 0.030);
  sky += stars(d, 170.0, 0.12, 0.07) * 0.7 + stars(d, 420.0, 0.3 * smoothstep(-0.3, 0.5, n1T(d * 3.0, 0.0)), 0.12) * 0.2 + stars(d, 45.0, 0.07, 0.03) * 2.5;
  vec3 q = d * 2.6 + 0.5 * grad(d * 3.0).xyz + 4.0;
  float veil = ridgeT(q, 2.6 * wide, 7) * smoothstep(-0.25, 0.4, n1(d * 1.5 + 2.0));
  sky += veil * veil * mix(vec3(0.02, 0.10, 0.22), vec3(0.24, 0.04, 0.12), smoothstep(-0.3, 0.3, n1(d * 2.0 + 9.0)));
  return sky;
}
