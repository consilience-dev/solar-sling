precision highp float;

uniform float uHaloScale;

#include <planet_light>
#include <relativity>

in vec3 vRest;
in vec3 vLocal;
in float vDoppler;
out vec4 outColor;

void main() {
  vec3 view = plViewDir(vRest);
  vec3 q = (vRest - uCenter) / uRadius;
  vec3 closest = q - dot(q, view) * view;
  float b = length(closest);
  vec3 n = closest / max(b, 1e-4);
  float height = max(b - 1.0, 0.0);
  float glow = 0.62 * exp(-height / 0.020) + 0.13 * exp(-height / 0.075);
  float fade = 1.0 - smoothstep(0.35, 1.0, height / (uHaloScale - 1.0));
  vec3 light = vec3(0.02);
  for (int i = 0; i < 2; i++) {
    light += uLightColor[i] * smoothstep(-0.30, 0.70, dot(n, uLightDir[i]));
  }
  vec3 color = uAirColor * uAtmosphere * glow * fade * fade * light;
  outColor = vec4(uRelBeta > 0.0 ? relSurface(color, PL_LIGHT_K, vDoppler) : color, 0.0);
}
