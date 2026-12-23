#include <star/relativity>
uniform float uRadius;
out vec3 vUnit;
out vec3 vWorld;

void main() {
  vUnit = position;
  vec4 world = modelMatrix * vec4(position * uRadius, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(relWorldPosition(world.xyz), 1.0);
}
