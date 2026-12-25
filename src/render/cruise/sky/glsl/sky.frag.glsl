#include <common>
#include <relativity>
#include <skyshade>
uniform float uRelEye;
#ifndef AT_REST
uniform sampler2D uHalf; // the same picture in fewer pixels, see half.ts
uniform bool uIsHalf;
in vec2 vUv;
#endif
in vec3 vRay;
out vec4 outColor;
void main() {
  vec3 seen = normalize(vRay);
#ifdef AT_REST
  outColor = vec4(shadeSky(seen, 1.0), 1.0);
#else
  if (uIsHalf) {
    outColor = textureLod(uHalf, vUv, 0.0);
    return;
  }
  // Each pixel is a direction the crew sees, so undo the aberration to find what is really there.
  // Alpha says how much of the far stars is hidden: nothing yet.
  outColor = vec4(shadeSky(relUnaberrate(seen), relDopplerApparent(seen)), 0.0);
  // The eye opens for light, not for the darkest value of the display.
  vec3 least = uDeep * (FLOOR_FAST + FLOOR_PAINT * uPaint);
  outColor.rgb = least + (outColor.rgb - least) * uRelEye;
#endif
}
