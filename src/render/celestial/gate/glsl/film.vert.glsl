#include <relativity>
out vec2 vP;
out float vShift;

void main() {
  vP = position.xy;
  vec3 world = (modelMatrix * vec4(position, 1.0)).xyz;
  vShift = relDoppler(normalize(world - uRelCamPos));
  gl_Position = projectionMatrix * viewMatrix * vec4(relWorldPosition(world), 1.0);
}
