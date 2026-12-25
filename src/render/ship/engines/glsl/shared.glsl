// What every part of the engines knows. Lengths are in the ship's own size; `uPush` is 0 adrift and 1 under thrust,
// `uSurge` jumps to 1 with a boost and dies away, `uFlare` is the flicker that all parts share, about 1.
uniform float uTime;
uniform float uPush;
uniform float uSurge;
uniform float uFlare;
uniform vec3 uHot;
uniform vec3 uNear;
uniform vec3 uFar;
uniform sampler2D uGrain;

const float TAU = 6.2831853;

float h1(float x) {
  return fract(sin(x * 91.345) * 47453.5453);
}

// Thin bright lines where the grain crosses its middle.
float ridge(float n, float sharp) {
  return pow(max(0.0, 1.0 - abs(2.0 * n - 1.0)), sharp);
}

mat2 turned(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, s, -s, c);
}
