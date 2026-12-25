// How high the rock itself stands up round each place, eight ways: with it a rock shades itself, craters and all,
// whatever way it is turned and however far off it is. The sine of the angle above the level is stored.
#include <rock-face>
uniform highp sampler2DArray uHeight;
uniform int uFace;
uniform int uFirst;   // layer of this rock's first face
uniform float uInner; // of the height picture
uniform float uRim;
uniform float uOwn;   // texels of this picture for each of the height picture's
uniform vec3 uStretch;
layout(location = 0) out vec4 outA;
layout(location = 1) out vec4 outB;
float heightAt(vec3 d) {
  vec3 f = faceOf(d);
  vec2 t = (f.xy * 0.5 + 0.5) * uInner + uRim - 0.5;
  ivec2 i = ivec2(floor(t));
  vec2 k = t - vec2(i);
  int layer = uFirst + int(f.z);
  vec4 h = vec4(texelFetch(uHeight, ivec3(i, layer), 0).r, texelFetch(uHeight, ivec3(i + ivec2(1, 0), layer), 0).r,
                texelFetch(uHeight, ivec3(i + ivec2(0, 1), layer), 0).r, texelFetch(uHeight, ivec3(i + ivec2(1, 1), layer), 0).r);
  vec2 y = mix(h.xy, h.zw, k.y);
  return mix(y.x, y.y, k.x);
}
void main() {
  vec3 up = faceWay(uFace, (gl_FragCoord.xy / uOwn - uRim) / uInner * 2.0 - 1.0);
  vec3 u, v, w;
  faceAxes(uFace, u, v, w);
  u = normalize(u - up * dot(u, up));
  v = cross(up, u);
  vec3 here = up * heightAt(up) * uStretch;
  float found[8];
  for (int k = 0; k < 8; k++) {
    float angle = float(k) * 0.785398163397;
    vec3 way = cos(angle) * u + sin(angle) * v;
    float high = -1.0;
    for (int i = 0; i < STEPS; i++) {
      float a = NEAREST * pow(FARTHEST / NEAREST, float(i) / float(STEPS - 1));
      vec3 d = cos(a) * up + sin(a) * way;
      high = max(high, dot(normalize(d * heightAt(d) * uStretch - here), up));
    }
    found[k] = high * 0.5 + 0.5;
  }
  outA = vec4(found[0], found[1], found[2], found[3]);
  outB = vec4(found[4], found[5], found[6], found[7]);
}
