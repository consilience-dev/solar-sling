precision highp float;
uniform float uClock, uCharge;
uniform vec3 uA, uB;
in vec3 vP;
in vec3 vN;
in vec3 vE;
out vec4 outColor;
#include <study_noise>
#include <study_volume>
// A caught piece of star: threads of fire wound round it, faster at its middle.
void main() {
  vec3 p = normalize(vP);
  float mu = max(dot(normalize(vN), -normalize(vE)), 0.0);
  float a = uClock * (0.9 - 0.6 * p.y * p.y);
  p.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xz;
  vec3 q = p * 3.0 + 0.7 * gradT(p * 4.0 + uClock * 0.2, 0.0).xyz;
  float thread = ridgeT(q * vec3(1.0, 2.6, 1.0) + uClock * 0.15, 0.03, 5);
  float heat = 0.25 + 1.5 * thread * thread + 0.6 * fbmT(q * 1.4 + 9.0, 0.03, 4);
  vec3 c = mix(uA * 0.4, uB, smoothstep(0.25, 1.1, heat)) * (0.18 + 1.1 * max(heat, 0.0));
  outColor = vec4((c * (0.45 + 0.55 * mu) + uB * pow(1.0 - mu, 3.0)) * uCharge, 1.0);
}
