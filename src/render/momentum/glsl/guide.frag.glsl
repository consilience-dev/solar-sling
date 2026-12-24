#include <common>
uniform vec3 uColor;
in vec3 vNormal;
in vec3 vWorld;
flat in float vLight;
flat in float vBeat;
out vec4 outColor;

void main() {
  vec3 n = normalize(vNormal);
  float key = 0.6 + 0.4 * saturate1(dot(n, normalize(vec3(-0.6, 0.65, 0.35))));
  outColor = vec4(uColor * key * vLight * (REST + BEAT * vBeat), 1.0);
}
