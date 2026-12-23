#include <common>
in vec4 vColor;
out vec4 outColor;

void main() {
  float x = abs(vColor.a);
  float soft = saturate1(1.0 - x);
  // A hot core inside a wide glow. It only adds light, so rocks and stars stay visible behind it.
  float core = smoothstep(0.42, 0.1, x);
  float light = dot(vColor.rgb, vec3(0.333));
  outColor = vec4(vColor.rgb * soft * soft + vec3(light) * core * 0.6, 0.0);
}
