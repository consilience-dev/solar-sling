// Colour, range and rotation helpers. All colour maths is linear unless a name says sRGB.
const float PI = 3.14159265359;
const float TAU = 6.28318530718;

float saturate1(float x) { return clamp(x, 0.0, 1.0); }
vec3 saturate3(vec3 x) { return clamp(x, 0.0, 1.0); }

float luminance3(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

vec3 linearToSrgb(vec3 c) {
  c = max(c, 0.0);
  return mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

vec3 srgbToLinear(vec3 c) {
  c = max(c, 0.0);
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}

float remap(float x, float a, float b, float c, float d) { return c + (d - c) * (x - a) / (b - a); }
float remap01(float x, float a, float b) { return saturate1((x - a) / (b - a)); }

mat2 rotate2(float a) {
  float s = sin(a);
  float c = cos(a);
  return mat2(c, s, -s, c);
}

/** Rotates v around the unit axis by angle a. */
vec3 rotateAxis(vec3 v, vec3 axis, float a) {
  float s = sin(a);
  float c = cos(a);
  return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
}

/** Uniform noise in 0..1 to triangular noise in -1..1, which hides 8-bit steps evenly at any level. */
float triangularNoise(float u) {
  float x = 2.0 * u - 1.0;
  return sign(x) * (1.0 - sqrt(max(0.0, 1.0 - abs(x))));
}

/** Blue-noise dither of one 8-bit step. Only for passes that write 8 bits themselves; the post chain already does it. */
vec3 ditherRgb(sampler2D blueNoise, ivec2 pixel) {
  float r = texelFetch(blueNoise, pixel & 63, 0).r;
  float g = texelFetch(blueNoise, (pixel + ivec2(23, 41)) & 63, 0).r;
  float b = texelFetch(blueNoise, (pixel + ivec2(47, 13)) & 63, 0).r;
  return vec3(triangularNoise(r), triangularNoise(g), triangularNoise(b)) / 255.0;
}
