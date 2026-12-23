#include <common>
in vec3 vWorld;
in vec3 vNormal;
in vec3 vPaint;
flat in float vGlow;
flat in vec4 vTint;
out vec4 outColor;

void main() {
  vec3 n = normalize(vNormal);
  float facing = saturate1(abs(dot(n, normalize(cameraPosition - vWorld))));
  // Glass: hardly there where it is seen face on, bright along its edges.
  float edge = pow(1.0 - facing, 2.2);
  // The roof is lighter than the belly, so that a roll can be read.
  float roof = 0.5 + 0.5 * n.y;
  vec3 light = vTint.rgb * (0.16 + 0.34 * roof + 1.7 * edge);
  // The ship's own lamps still tell its nose, tail and sides apart.
  light += vPaint * min(vGlow, 2.0) * 0.7;
  float cover = 0.3 + 0.35 * edge;
  outColor = vec4(light, cover) * vTint.a;
}
