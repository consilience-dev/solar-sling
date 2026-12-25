#include <relativity>
// A square round the middle of the star that faces the eye.
out vec2 vP; // in radii of the star
out float vAway;

void main() {
  vec3 center = modelMatrix[3].xyz;
  vec3 axis = cameraPosition - center;
  vAway = length(axis) / RADIUS;
  axis = normalize(axis);
  vec3 right = normalize(cross(vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), axis));
  // From close by a flat square would cut through the ball, so its edge grows to what is seen of it.
  float grown = vAway / sqrt(max(vAway * vAway - 1.0, 0.05));
  vP = position.xy * 2.0 * WIDE;
  vec3 world = center + (right * vP.x + cross(axis, right) * vP.y) * RADIUS * grown;
  gl_Position = projectionMatrix * viewMatrix * vec4(relWorldPosition(world), 1.0);
}
