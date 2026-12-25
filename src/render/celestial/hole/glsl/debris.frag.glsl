precision highp float;
uniform vec3 uGlow;
uniform vec3 uStone;
uniform vec3 uHole;
in vec3 vNormal1;
in vec3 vPlace;
in vec3 vRock;
in float vSize;
out vec4 outColor;
#include <noise>
void main() {
  vec3 n = normalize(vNormal1);
  float rough = fbm(vRock * 2.4 + 3.0, 4) - 0.5;
  n = normalize(n + 0.9 * vec3(dFdx(rough), dFdy(rough), 0.0) * 2.0);
  // The gas is a wide lamp, so its light reaches a little round the edge.
  float lit = max(0.0, dot(n, -normalize(vPlace)) * 0.85 + 0.12);
  // Light that only just passes the edge catches dust there.
  vec3 sight = normalize(uHole + vPlace - cameraPosition);
  float rim = pow(1.0 - abs(dot(n, sight)), 4.0) * max(0.0, dot(n, -normalize(vPlace)) + 0.35);
  lit += 0.5 * rim;
  outColor = vec4(uStone * (0.75 + 1.1 * rough) * (uGlow * lit * lit + vec3(0.006, 0.010, 0.022)), 1.0);
}
