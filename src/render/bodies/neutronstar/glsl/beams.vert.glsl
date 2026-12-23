#include <neutronstar/common>
// A closed cone from the centre along +z, length 1 and slope 1, once per beam.
in float aSide;
uniform float uReach;
uniform float uProxyTan;
out vec3 vRest;
out vec3 vLocal;
out vec3 vRay;           // observer to fragment, magnetic frame, in radii
flat out float vSide;

void main() {
  vec3 p = position * vec3(uProxyTan, uProxyTan, 1.0) * uReach;
  vLocal = p;
  vSide = aSide;
  vRest = (modelMatrix * vec4(uMag * p * uRadius, 1.0)).xyz;
  float size = uRadius * length(modelMatrix[0].xyz);
  vRay = isOrthographic ? nsToMag(modelMatrix, nsRay(vRest)) * 1e4
                        : transpose(uMag) * (transpose(mat3(modelMatrix)) * (vRest - cameraPosition)) /
                              (size * length(modelMatrix[0].xyz));
  gl_Position = projectionMatrix * viewMatrix * vec4(relWorldPosition(vRest), 1.0);
}
