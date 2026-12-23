#include <common>
in vec2 vAt;
flat in vec4 vLight;
out vec4 outColor;

void main() {
  float r = length(vAt);
  float spot = pow(saturate1(1.0 - r), 2.5);
  float ring = smoothstep(vLight.a, 0.5 + 0.5 * vLight.a, r) * smoothstep(1.0, 0.94, r);
  // It only adds light, so whatever is behind it stays in view.
  outColor = vec4(vLight.rgb * (vLight.a > 0.0 ? ring : spot), 0.0);
}
