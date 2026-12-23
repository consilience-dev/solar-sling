#include <common>
#include <relativity>
#include <skyshade>
uniform float uRelEye;
in vec3 vRay;
out vec4 outColor;
void main() {
  vec3 seen = normalize(vRay);
#ifdef AT_REST
  outColor = vec4(shadeSky(seen, 1.0), 1.0);
#else
  // Each pixel is a direction the crew sees, so undo the aberration to find what is really there.
  outColor = vec4(shadeSky(relUnaberrate(seen), relDopplerApparent(seen)), 1.0);
  // The eye opens for light, not for the darkest value of the display.
  vec3 least = uDeep * (FLOOR_FAST + FLOOR_PAINT * uPaint);
  outColor.rgb = least + (outColor.rgb - least) * uRelEye;
#endif
}
