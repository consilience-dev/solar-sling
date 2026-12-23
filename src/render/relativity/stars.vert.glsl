#include <relativity>
uniform vec3 uObserver;
uniform float uPixelScale;
in float aTempK;
in float aFlux;
out vec3 vColor;
out float vSize;

void main() {
  vec3 dRest = normalize(position - uObserver);
  vColor = aFlux * relBlackbodyPoint(aTempK, relDoppler(dRest));
  // Brighter stars get a larger sprite so their halo has room.
  float peak = max(vColor.r, max(vColor.g, vColor.b));
  vSize = clamp(STAR_SIZE_MIN + STAR_SIZE_GAIN * sqrt(peak), STAR_SIZE_MIN, STAR_SIZE_MAX);
  gl_Position = projectionMatrix * viewMatrix * vec4(relWorldPosition(position), 1.0);
  gl_PointSize = vSize * uPixelScale;
}
