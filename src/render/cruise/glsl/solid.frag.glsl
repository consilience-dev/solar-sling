#include <common>
#include <noise>
uniform float uTime;
uniform vec3 uKey;
uniform vec3 uFill;
uniform vec3 uHazard;
in vec3 vWorld;
in vec3 vLocal;
in vec4 vTint;
flat in vec3 vCenter;
out vec4 outColor;

void main() {
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  vec3 toEye = normalize(cameraPosition - vWorld);
  if (dot(n, toEye) < 0.0) n = -n;
  float key = saturate1(dot(n, normalize(vec3(-0.6, 0.65, 0.35))));
  float back = saturate1(dot(n, normalize(vec3(0.3, 0.2, -1.0))));
  float rim = pow(1.0 - saturate1(dot(n, toEye)), 2.5);
  vec3 c;
  if (vTint.w < 0.5) {
    float grain = fbm(vLocal * 3.1 + vCenter * 0.13, 4);
    float crack = pow(ridgedFbm(vLocal * 1.1 + vCenter * 0.21, 3), 9.0);
    vec3 paint = vTint.rgb * (0.45 + 0.9 * grain);
    c = paint * (0.1 + 1.25 * smoothstep(0.05, 0.75, key)) + paint * uFill * (0.25 + 0.8 * back);
    // Heated cracks and an orange rim mark it as something that hurts.
    c += uHazard * (2.6 * crack + 0.8 * rim);
  } else if (vTint.w < 1.5) {
    // Delivery capsule: cream box, warm stripe, blinking lamp.
    float stripe = smoothstep(0.02, 0.0, abs(abs(vLocal.x) - 0.22) - 0.09);
    vec3 paint = mix(vec3(0.85, 0.75, 0.6), vTint.rgb, stripe);
    c = paint * (0.22 + 0.95 * key) + paint * uFill * 0.4 * back + vTint.rgb * 0.7 * rim;
    float lamp = smoothstep(0.26, 0.12, length(vLocal - vec3(0.0, 0.62, 0.0)));
    c += vec3(1.0, 0.45, 0.12) * lamp * (1.0 + 5.0 * step(0.5, fract(uTime * 1.5 + vCenter.x)));
  } else {
    c = vTint.rgb * (0.16 + 1.0 * key + 1.5 * pow(key, 12.0)) + vTint.rgb * uFill * (0.3 + back) + 0.6 * rim * uKey;
  }
  outColor = vec4(c, 1.0);
}
