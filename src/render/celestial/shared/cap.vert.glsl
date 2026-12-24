// Rays round the direction to a body, up to uReach from its middle. What is there is worked out for each pixel.
#include <relativity>

uniform vec3 uToMiddle; // from the eye, in radii of the body
uniform mat3 uFrame;    // columns: two sides, and the way to the middle
uniform float uRadius;  // cu
uniform float uAcross;  // half the angle that is covered

out vec3 vRay;

void main() {
  float a = uAcross * position.x;
  vec3 dir = uFrame * vec3(sin(a) * cos(position.y), sin(a) * sin(position.y), cos(a));
  // At the depth of the ball, so that a ship in front of it is in front of it, and one behind is hidden.
  float middle = dot(uToMiddle, dir);
  vec3 off = uToMiddle - dir * middle;
  float along = max(middle - sqrt(max(1.0 - dot(off, off), 0.0)), 0.02);
  if (middle <= 0.0) along = 1.0;
  vRay = dir * along;
  gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + vRay * uRadius, 1.0);
}
