// The true edge of a belt rock. Bright when the ship is close.
#include <transit-hazard>

void main() {
  float px = fwidth(vLocal.x);
  float r = length(vLocal);
  float reach = length(vFrame.xy - uShip);
  float near = 1.0 - smoothstep(10.0, 60.0, reach);
  float a = stroke(r - vFrame.w, 1.8, px) * mix(0.42, 1.0, near);
  outColor = vec4(uHazard * mix(1.0, 1.25, near) * a, a);
}
