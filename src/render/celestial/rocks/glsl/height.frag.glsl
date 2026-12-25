// One face of a rock, or a tile of it: the distance from the middle.
#include <rock-shape>
uniform int uFace;
uniform float uInner;  // texels of the face itself
uniform float uRim;    // and of the rim round it
uniform float uAdd;    // 0.5 for a picture, 0 for the corners of a net
uniform float uGrain;
out vec4 outHeight;
void main() {
  vec2 at = (gl_FragCoord.xy - 0.5 + uAdd - uRim) / uInner * 2.0 - 1.0;
  outHeight = vec4(rockAt(faceWay(uFace, at), uGrain).r, 0.0, 0.0, 1.0);
}
