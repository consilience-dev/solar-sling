#include <relativity>
uniform vec3 uCenter;
uniform float uScale;      // horizon radius in world units
uniform float uExtent;     // half size of the picture in horizon radii
out vec3 vApparent;        // where this corner appears, world space

const float MAX_HALF_ANGLE = 1.22;

void main() {
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float halfSize = uExtent * uScale;
  if (!isOrthographic) {
    // Face the observer, and grow so that the sphere of influence fits even from close by.
    vec3 observer = uRelBeta == 0.0 ? cameraPosition : uRelCamPos;
    vec3 axis = observer - uCenter;
    float dist = max(length(axis), 1e-3 * uScale);
    axis /= dist;
    right = cross(up, axis);
    float across = length(right);
    right = across > 1e-3 ? right / across : vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    up = cross(axis, right);
    float angle = asin(min(halfSize / dist, 1.0));
    halfSize = dist * tan(min(angle, MAX_HALF_ANGLE));
  }
  vec3 world = uCenter + (right * position.x + up * position.y) * halfSize;
  vApparent = relWorldPosition(world);
  gl_Position = projectionMatrix * viewMatrix * vec4(vApparent, 1.0);
}
