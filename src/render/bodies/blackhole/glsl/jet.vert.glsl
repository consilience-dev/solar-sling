#include <relativity>
uniform vec3 uCenter;
uniform float uScale;
uniform vec3 uAxis;         // disc normal, world space
uniform float uReach;       // length, horizon radii
uniform float uWide;        // half width of the quad at the tip, horizon radii
out vec3 vJet;              // x across, y along, z = +1 or -1 for the two jets
out vec3 vRest;

void main() {
  vec3 observer = isOrthographic ? cameraPosition : uRelBeta == 0.0 ? cameraPosition : uRelCamPos;
  float along = position.y * uReach;
  float across = position.x * mix(3.0, uWide, position.y);
  vec3 center = uCenter + uAxis * position.z * along * uScale;
  vec3 view = isOrthographic ? vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2])
                             : observer - center;
  vec3 side = cross(uAxis, view);
  side /= max(length(side), 1e-4);
  vJet = vec3(across, along, position.z);
  vRest = center + side * across * uScale;
  gl_Position = projectionMatrix * viewMatrix * vec4(relWorldPosition(vRest), 1.0);
}
