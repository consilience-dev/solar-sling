#include <relativity>
in vec3 vRest;
out vec4 outColor;
void main() {
  vec3 ink = vec3(0.012, 0.007, 0.045);
  outColor = vec4(relSurface(ink, 5800.0, relDoppler(normalize(vRest - uRelCamPos))), 1.0);
}
