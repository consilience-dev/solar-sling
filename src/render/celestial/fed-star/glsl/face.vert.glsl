#include <relativity>
out vec3 vUnit;
out vec3 vEye; // to the eye, in the axes of the star

void main() {
  vUnit = position / RADIUS;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vEye = (cameraPosition - world.xyz) * mat3(modelMatrix);
  gl_Position = projectionMatrix * viewMatrix * vec4(relWorldPosition(world.xyz), 1.0);
}
