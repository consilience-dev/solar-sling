#include <common>
#include <noise>
uniform float uTime;
in vec2 vP;
in vec4 vColor;
flat in vec3 vMore;
out vec4 outColor;

void main() {
  int kind = int(vMore.x + 0.5);
  float age = vMore.y;
  float seed = vMore.z;
  float r = length(vP);
  float light = 0.0;
  float white = 0.0;
  if (kind == 0) {
    light = pow(max(1.0 - r, 0.0), 2.4);
    white = pow(max(1.0 - r, 0.0), 9.0);
  } else if (kind == 1) {
    float across = max(1.0 - vP.y * vP.y, 0.0);
    light = across * across * pow(max(1.0 - abs(vP.x), 0.0), 0.7);
    white = 0.7 * light * pow(across, 10.0);
  } else if (kind == 2) {
    // Fuel wisp: three glowing filaments curling around a bright seed.
    for (int i = 0; i < 3; i++) {
      float a = seed * 6.28 + float(i) * 2.094 + uTime * (0.7 + 0.2 * float(i));
      vec2 q = rotate2(a) * vP;
      float bend = 0.22 * sin(q.x * 4.2 + uTime * 1.6 + float(i)) * (0.3 + abs(q.x));
      float d = abs(q.y - bend);
      light += 0.022 / (d + 0.02) * smoothstep(1.0, 0.15, abs(q.x)) * smoothstep(1.0, 0.6, r);
    }
    white = exp(-r * r * 34.0) * 2.0;
    light += exp(-r * r * 5.0) * 0.5;
  } else if (kind == 3) {
    // Fuel bloom: a slowly turning flower of gas with a white-hot heart.
    float a = atan(vP.y, vP.x) + uTime * 0.25 + seed * 6.28;
    float petal = 0.5 + 0.5 * cos(a * 6.0 + 1.2 * sin(r * 5.0 - uTime));
    float n = fbm(vec3(vP * 2.4, seed * 10.0 + uTime * 0.2), 3);
    float edge = 0.55 + 0.3 * petal;
    light = smoothstep(edge + 0.12, edge - 0.45, r) * (0.35 + 1.3 * n * n);
    light += 0.9 * exp(-pow((r - edge * 0.86) * 13.0, 2.0)) * (0.35 + 0.65 * petal);
    light *= smoothstep(1.0, 0.85, r);
    white = exp(-r * r * 26.0) * 2.4;
  } else {
    // Ring of light. It thins out as it grows.
    float w = mix(0.07, 0.016, age);
    float d = (r - (0.94 - w)) / w;
    light = exp(-d * d) + 0.12 * smoothstep(0.55, 0.9, r) * smoothstep(1.0, 0.9, r);
    white = 0.5 * exp(-d * d * 6.0);
  }
  vec3 c = vColor.rgb * light + max(vColor.r, max(vColor.g, vColor.b)) * white;
  outColor = vec4(c, saturate1(light) * vColor.a);
}
