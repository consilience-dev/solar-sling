precision highp float;
uniform float uClock, uSpeed, uBright;
uniform vec2 uSpan;
uniform vec3 uA, uB;
in vec4 vAt;
in float vVeil;
in float vThin;
out vec4 outColor;
#include <study_noise>
#include <study_volume>
void main() {
  float t = vAt.x, x = vAt.y, seed = vAt.z;
  float run = uClock * uSpeed;
  float soft = 1.0 - x * x;
  // Its front is torn: some threads run ahead of the others.
  float stray = 0.06 * n1T(vec3(seed, 0.5, 2.0), 0.0);
  float shown = smoothstep(uSpan.x - 0.01, uSpan.x + 0.07, t + stray) * (1.0 - smoothstep(uSpan.y - 0.05, uSpan.y, t + stray));
  float k;
  if (vVeil > 0.5) {
    vec3 q = vec3(x * 1.3 + seed, t * 9.0 - run * 9.0, seed * 0.37 + uClock * 0.12);
    q.x += 0.9 * n1T(q * 0.8, 0.0);
    float wisp = pow(max(1.0 - 2.6 * abs(fbmT(q * vec3(2.3, 1.0, 1.0), 0.0, 4)), 0.0), 2.5);
    k = soft * soft * (0.02 + 1.1 * wisp) * 0.6;
  } else {
    float knots = 0.1 + 3.4 * pow(max(0.5 + 1.1 * n1T(vec3(seed, t * 13.0 - run * 13.0, 0.3), 0.0), 0.0), 4.0);
    k = soft * knots * vThin;
  }
  k *= vAt.w * uBright * shown;
  // Hotter where it is pressed together.
  outColor = vec4(mix(uA, uB, clamp(0.55 * k + 0.75 * t * t, 0.0, 1.0)) * k, 1.0);
}
