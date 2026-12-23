#include <common>
#include <relativity>
uniform sampler2D uPuffs;
uniform vec3 uShadow;
uniform vec3 uMid;
uniform vec3 uBright;
uniform vec3 uAccent;
in vec2 vUv;
in vec2 vP;
in vec3 vTint;
in float vAlpha;
in float vD;
flat in vec2 vKind;
out vec4 outColor;

void main() {
  vec4 t = texture(uPuffs, vUv);
  // Turned tiles would show their neighbours in the corners.
  float body = t.r * vAlpha * (1.0 - smoothstep(0.8, 0.98, length(vP)));
  float light = saturate1(vTint.x * 0.62 + 1.5 * (t.g - 0.5));
  if (vKind.x > 0.5) {
    // Dark cloud: hides what is behind it. Only the side facing the galactic centre glows a little.
    vec3 c = mix(uShadow * 0.12, uMid * 0.4, pow(light, 3.0));
    c += uAccent * 0.35 * pow(light, 5.0) * t.b;
    float a = saturate1(body * 1.25) * 0.86;
    outColor = vec4(relSurface(c, 5000.0, vD) * a, a);
    return;
  }
  vec3 c = mix(uShadow, uMid, light);
  c = mix(c, uBright, pow(light, 3.0) * 0.6);
  c += uAccent * 0.9 * pow(light, 4.0) * t.b;
  // Grains that hit the ship at this speed burn: an orange shimmer on the filaments when close.
  vec3 hot = vec3(1.0, 0.2, 0.045) * (0.12 + 2.6 * t.b) * vKind.y;
  float a = body * 0.5;
  outColor = vec4((relSurface(c, 5800.0, vD) + hot) * a, a * 0.8);
}
