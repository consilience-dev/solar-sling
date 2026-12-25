// The way the surface faces, from the heights: how far it leans along the two sides of the face, away from the middle.
// Any net of triangles is shaded the same with it.
#include <rock-face>
uniform highp sampler2DArray uHeight;
uniform int uFace;
uniform int uLayer;
uniform float uInner;
uniform float uRim;
uniform vec3 uStretch;
out vec4 outNormal;
vec3 spot(ivec2 t) {
  t = clamp(t, ivec2(0), textureSize(uHeight, 0).xy - 1);
  vec2 at = (vec2(t) + 0.5 - uRim) / uInner * 2.0 - 1.0;
  return faceWay(uFace, at) * texelFetch(uHeight, ivec3(t, uLayer), 0).r * uStretch;
}
void main() {
  ivec2 t = ivec2(gl_FragCoord.xy);
  vec3 n = cross(spot(t + ivec2(1, 0)) - spot(t - ivec2(1, 0)), spot(t + ivec2(0, 1)) - spot(t - ivec2(0, 1)));
  vec3 up = faceWay(uFace, (gl_FragCoord.xy - uRim) / uInner * 2.0 - 1.0), u, v, w;
  faceAxes(uFace, u, v, w);
  u = normalize(u - up * dot(u, up));
  n = normalize(n);
  outNormal = vec4(dot(n, u), dot(n, cross(up, u)), 0.0, 1.0);
}
