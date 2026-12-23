#define MAX_LIGHTS 4
uniform vec3 uColor;
uniform vec3 uEmissive;
uniform vec3 uRim;
uniform vec3 uNight;
uniform vec4 uLightPos[MAX_LIGHTS]; // w = intensity
uniform vec3 uLightColor[MAX_LIGHTS];
in vec3 vWorld;
in vec3 vNormal;
out vec4 outColor;

#include <common>

void main() {
  vec3 n = normalize(vNormal);
  vec3 toEye = isOrthographic ? vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]) : normalize(cameraPosition - vWorld);
  float facing = saturate1(dot(n, toEye));
  vec3 c = uEmissive * (0.45 + 0.55 * pow(facing, 0.6));
  c += uNight * uColor;
  float lit = 0.0;
  for (int i = 0; i < MAX_LIGHTS; i++) {
    float d = dot(n, normalize(uLightPos[i].xyz - vWorld + vec3(0.0, 0.0, 1e-4)));
    float day = smoothstep(-0.12, 0.3, d) * (0.35 + 0.65 * saturate1(d)) * uLightPos[i].w;
    c += day * uColor * uLightColor[i];
    lit += day;
  }
#ifdef SELF_LIT
  lit = 1.0;
#endif
  c += uRim * pow(1.0 - facing, 3.0) * (0.15 + lit);
  outColor = vec4(c, 1.0);
}
