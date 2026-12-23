#include <relativity>

out vec3 vRest;   // world position before aberration
out vec3 vLocal;  // position in the mesh's own frame
out float vDoppler;

void main() {
  vLocal = position;
  vRest = (modelMatrix * vec4(position, 1.0)).xyz;
  vDoppler = uRelBeta > 0.0 ? relDoppler(normalize(vRest - uRelCamPos)) : 1.0;
  vec3 seen = uRelBeta > 0.0 ? relWorldPosition(vRest) : vRest;
  gl_Position = projectionMatrix * viewMatrix * vec4(seen, 1.0);
}
