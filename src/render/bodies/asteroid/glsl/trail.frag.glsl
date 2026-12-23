#include <noise>
#include <relativity>
in vec2 vUv;
in vec4 vColor;
in float vAge;
in vec3 vRest;
out vec4 outColor;

void main() {
  float fade = 1.0 - vAge;
  vec3 light;
  float cover;
  if (vColor.w > 0.5) {
    float r = length(vUv);
    float cloud = fbm(vec3(vUv * 1.7, vAge * 1.5) + vColor.rgb * 40.0, 4);
    float body = smoothstep(1.0, 0.15, r + (cloud - 0.5) * 1.1);
    cover = body * fade * fade * 0.6;
    float flash = exp(-vAge * 16.0) * exp(-r * r * 9.0);
    vec3 lit = vColor.rgb * mix(vec3(0.3, 0.22, 0.6), vec3(1.3, 1.1, 1.0), smoothstep(0.35, 0.7, cloud));
    light = lit * cover + vec3(3.0, 2.2, 1.5) * flash;
  } else {
    float along = vUv.y * 0.5 + 0.5;
    float across = 1.0 - vUv.x * vUv.x;
    float body = across * across * along * along * fade;
    cover = body * 0.45;
    vec3 hot = mix(vColor.rgb * 0.8 + 0.05, vec3(2.6, 1.7, 0.95), along * along * exp(-vAge * 3.5));
    light = hot * body * 1.5;
  }
  light = relSurface(light, 5800.0, relDoppler(normalize(vRest - uRelCamPos)));
  outColor = vec4(light, cover);
}
