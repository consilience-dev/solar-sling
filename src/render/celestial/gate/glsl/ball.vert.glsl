#include <relativity>
out vec3 vP;
out vec3 vN;
out vec3 vE;
out float vShift;

void main() {
  vP = position;
  vN = normalMatrix * normal;
  vec3 world = (modelMatrix * vec4(position, 1.0)).xyz;
  vShift = relDoppler(normalize(world - uRelCamPos));
  vec4 e = viewMatrix * vec4(relWorldPosition(world), 1.0);
  vE = e.xyz;
  gl_Position = projectionMatrix * e;
}
