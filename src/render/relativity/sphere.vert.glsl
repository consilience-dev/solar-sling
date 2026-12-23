#include <relativity>
out vec3 vRest;
out vec3 vNormal;

void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vRest = world.xyz;
  vNormal = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * vec4(relWorldPosition(world.xyz), 1.0);
}
