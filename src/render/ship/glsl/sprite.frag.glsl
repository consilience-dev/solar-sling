precision highp float;
#include <ship-common>
in vec2 vUv;
flat in vec4 vData;
flat in vec2 vMisc;
out vec4 outColor;
void main() {
  float r = length(vUv);
  if (r > 1.0) discard;
  float age = vData.z;
  float soft = 1.0 - smoothstep(0.0, 1.0, r);
  int kind = int(vData.w + 0.5);
  vec3 c = vec3(0.0);
  float a = 0.0;
  if (kind == 0) {
    // Engine flare: white heart, blue halo, long thin glint.
    float glint = exp(-abs(vUv.x) * 26.0) * pow(1.0 - abs(vUv.y), 3.0) + exp(-abs(vUv.y) * 26.0) * pow(1.0 - abs(vUv.x), 3.0);
    c = vec3(0.08, 0.42, 1.0) * soft * soft + vec3(2.0, 3.0, 3.6) * pow(soft, 9.0) + vec3(0.4, 0.8, 1.2) * glint * 0.45;
  } else if (kind == 1) {
    // Thruster puff: a lumpy little cloud with a lit side.
    float n = shipFbm(vec3(vUv * 2.2 + vMisc.y * 17.0, age * 1.5));
    float cloud = smoothstep(0.32 + age * 0.3, 0.62 + age * 0.3, soft * 0.95 + (n - 0.5) * 0.75);
    a = cloud * (1.0 - age) * 0.85;
    c = mix(vec3(0.1, 0.32, 1.05), vec3(1.0, 1.4, 1.75), smoothstep(-0.5, 0.6, vUv.x * 0.5 + vUv.y + n - 0.4)) * a;
    c += vec3(0.5, 1.4, 1.9) * pow(soft, 3.0) * pow(1.0 - age, 5.0);
  } else if (kind == 2) {
    // Spark.
    float heart = exp(-vUv.x * vUv.x * 14.0) * pow(1.0 - abs(vUv.y), 1.5);
    c = mix(vec3(9.0, 5.0, 1.6), vec3(3.4, 0.5, 0.08), age) * heart * (1.0 - age * age);
    a = heart * 0.4;
  } else if (kind == 3) {
    // Boost shock ring.
    float w = mix(0.07, 0.025, age);
    float ring = exp(-pow((r - 0.93) / w, 2.0)) + 0.16 * smoothstep(0.35, 0.93, r) * step(r, 0.93);
    float broken = 0.55 + 0.75 * shipNoise(vec3(normalize(vUv + 1e-5) * 3.0, vMisc.y * 9.0));
    c = mix(vec3(1.6, 2.6, 4.2), vec3(0.25, 0.3, 2.2), age) * ring * broken * pow(1.0 - age, 1.5);
  } else {
    // Damage smoke.
    float n = shipFbm(vec3(vUv * 1.9 + vMisc.y * 23.0, age * 2.0));
    a = smoothstep(0.3, 0.7, soft + (n - 0.5) * 0.8) * (1.0 - age) * 0.7;
    c = mix(vec3(0.05, 0.03, 0.09), vec3(0.2, 0.13, 0.26), n) * a;
    c += vec3(1.2, 0.3, 0.05) * a * pow(1.0 - age, 6.0);
  }
  outColor = vec4(c, a) * vMisc.x;
}
