#include <relativity>
in vec2 vUv;
in vec3 vColor;
in float vBeam;
in vec3 vRest;
out vec4 outColor;

void main() {
  float level;
  if (vBeam > 0.5) {
    float along = vUv.y * 0.5 + 0.5;
    float across = 1.0 - vUv.x * vUv.x;
    level = across * across * pow(1.0 - along, 1.6);
  } else {
    float r = min(length(vUv), 1.0);
    level = pow(1.0 - r, 2.5) + 0.35 * exp(-r * r * 40.0) * (1.0 - r);
  }
  vec3 c = relSurface(vColor * level, 3200.0, relDoppler(normalize(vRest - uRelCamPos)));
  outColor = vec4(c, 0.0);
}
