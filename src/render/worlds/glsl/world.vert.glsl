// A cap of rays round the direction to the body, from the first angle to the second. The shape itself is worked out for
// each pixel, so its edge is round at any distance. The vertices only have to cover it and to lie at its depth.
#include <relativity>

uniform vec3 uToMiddle; // from the eye, in radii of the drawn body
uniform mat3 uFrame;    // columns: two sides, and the way to the middle
uniform float uDrawn;   // radius of the drawn body, cu
uniform vec2 uAngles;

out vec3 vRay;
out float vDoppler;

void main() {
  float a = mix(uAngles.x, uAngles.y, position.x);
  vec3 dir = uFrame * vec3(sin(a) * cos(position.y), sin(a) * sin(position.y), cos(a));
  float middle = dot(uToMiddle, dir);
  vec3 off = uToMiddle - dir * middle;
  float along = middle - sqrt(max(1.0 - dot(off, off), 0.0));
  if (middle <= 0.0) along = 1.0;
  vRay = dir * along;
  vec3 at = cameraPosition + vRay * uDrawn * NEARER;
  vDoppler = relDoppler(dir);
  gl_Position = projectionMatrix * viewMatrix * vec4(relWorldPosition(at), 1.0);
}
