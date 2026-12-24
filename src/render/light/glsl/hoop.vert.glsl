// A hoop at rest beside the planet, seen by a ship near light speed.
#include <relativity>

void main() {
  vec3 world = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(relWorldPosition(world), 1.0);
}
