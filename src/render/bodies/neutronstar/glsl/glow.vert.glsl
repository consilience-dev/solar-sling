#include <neutronstar/common>
uniform float uExtent;
out vec2 vQ;
out vec3 vRest;
out mat3 vToMag;  // billboard axes (right, up, toward the camera) in the magnetic frame

void main() {
  vec3 centre = modelMatrix[3].xyz;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 axis = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  if (!isOrthographic) {
    // Face the camera point, not the view plane, so the glow stays round off-centre.
    axis = normalize(cameraPosition - centre);
    right = normalize(cross(up, axis));
    up = cross(axis, right);
  }
  vToMag = mat3(nsToMag(modelMatrix, right), nsToMag(modelMatrix, up), nsToMag(modelMatrix, axis));
  vQ = position.xy * uExtent;
  vRest = centre + (right * vQ.x + up * vQ.y) * uRadius * length(modelMatrix[0].xyz);
  gl_Position = projectionMatrix * viewMatrix * vec4(relWorldPosition(vRest), 1.0);
}
