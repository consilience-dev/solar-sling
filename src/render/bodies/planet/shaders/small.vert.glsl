#include <relativity>

uniform vec3 uCenter;
uniform float uRadius;
uniform float uDiscScale;

out vec2 vDisc;
out float vDoppler;

void main() {
  vDisc = position.xy * uDiscScale;
  vDoppler = uRelBeta > 0.0 ? relDoppler(normalize(uCenter - uRelCamPos)) : 1.0;
  vec3 seen = uRelBeta > 0.0 ? relWorldPosition(uCenter) : uCenter;
  vec4 viewPos = viewMatrix * vec4(seen, 1.0);
  // Aberration shrinks what lies ahead by D, as it does for the full sphere.
  viewPos.xy += vDisc * uRadius / vDoppler;
  gl_Position = projectionMatrix * viewPos;
}
