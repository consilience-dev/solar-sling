// A window on the sky just large enough for something small and far away. Its corners move as the sky does at speed.
#include <relativity>
uniform vec3 uWay;    // where it lies, world axes
uniform float uWide;  // half its width, tan
out vec3 vRay;
void main() {
  vec3 e1 = normalize(cross(uWay, abs(uWay.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0)));
  vec3 e2 = cross(e1, uWay);
  vRay = relAberrate(normalize(uWay + uWide * (position.x * e1 + position.y * e2))) * 1000.0;
  gl_Position = projectionMatrix * viewMatrix * vec4(uRelCamPos + vRay, 1.0);
  gl_Position.z = gl_Position.w;
}
