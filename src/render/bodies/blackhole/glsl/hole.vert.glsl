#include <relativity>
uniform vec3 uCenter;
uniform float uScale;      // horizon radius in world units
uniform float uExtent;     // half size of the picture in horizon radii
out vec3 vApparent;        // where this corner appears, world space
#ifdef NEAR
uniform float uAcross;     // the cap of rays reaches this far from the way to the hole, rad
#endif

const float MAX_HALF_ANGLE = 1.22;

void main() {
#ifdef NEAR
  // A cap of rays round the way to the hole: x goes from its middle to its edge, y round it. From near by it is the
  // whole sky, since the gas and the bent light are then all round the observer.
  vec3 way = uCenter - cameraPosition;
  float far = length(way);
  way /= far;
  vec3 side = normalize(cross(abs(way.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), way));
  float a = position.x * uAcross;
  vec3 dir = way * cos(a) + (side * cos(position.y) + cross(way, side) * sin(position.y)) * sin(a);
  // A large hole belongs to its map and not to the stream, so aberration does not move it.
  vApparent = cameraPosition + dir * far;
  gl_Position = projectionMatrix * viewMatrix * vec4(vApparent, 1.0);
  return;
#endif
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
