#include <common>
in vec3 vWorld;
in vec3 vNormal;
in vec3 vPaint;
flat in float vGlow;
flat in vec4 vTint;
flat in float vSolid;
out vec4 outColor;

void main() {
  vec3 n = normalize(vNormal);
  float facing = saturate1(abs(dot(n, normalize(cameraPosition - vWorld))));
  // Glass: hardly there where it is seen face on, bright along its edges.
  float edge = pow(1.0 - facing, 2.2);
  // The roof is lighter than the belly, so that a roll can be read.
  float roof = 0.5 + 0.5 * n.y;
  vec3 light = vTint.rgb * (0.16 + 0.34 * roof + 1.7 * edge);
  // Far away only its shape is left, light above and darker below.
  light = mix(light, vTint.rgb * (0.55 + 1.1 * roof), vSolid);
  // The ship's own lamps still tell its nose, tail and sides apart.
  light += vPaint * min(vGlow, 2.0) * 0.7;
  float cover = mix(0.3 + 0.35 * edge, 1.0, vSolid);
  outColor = vec4(light, cover) * vTint.a;
}
