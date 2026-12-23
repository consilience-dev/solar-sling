#include <star/relativity>
uniform float uRadius;
uniform float uExtent;     // half size of the quad in star radii
uniform float uSilhouette; // apparent limb radius / true radius (perspective)
out vec2 vQ;               // position in units of the visible disc radius
out vec3 vWorld;

void main() {
  vec3 center = modelMatrix[3].xyz;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  if (!isOrthographic) {
    // Face the camera point, not the view plane, so the glow stays concentric with the disc.
    vec3 axis = normalize(cameraPosition - center);
    right = normalize(cross(up, axis));
    up = cross(axis, right);
  }
  vQ = position.xy * uExtent;
  float scale = uRadius * uSilhouette * length(modelMatrix[0].xyz);
  vec3 world = center + (right * vQ.x + up * vQ.y) * scale;
  vWorld = world;
  gl_Position = projectionMatrix * viewMatrix * vec4(relWorldPosition(world), 1.0);
}
