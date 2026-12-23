#include <common>
#include <noise>
uniform float uTime;
uniform float uPull;
uniform float uPaid; // 0 while it holds, 1 where it parts
uniform float uGain;
in vec2 vAt;
out vec4 outColor;

const vec3 PALE = vec3(0.72, 1.0, 1.0);
const vec3 AMBER = vec3(1.0, 0.42, 0.06);

void main() {
  // While it pays out its threads come loose: they leave the middle, and there are gaps in them.
  float loose = smoothstep(0.0, 0.25, uPaid);
  float off = (valueNoise(vec3(vAt.x * 60.0, uTime * 9.0, 0.0)) - 0.5) * 1.3 * uPaid;
  float across = exp(-(3.5 + 5.0 * loose) * (vAt.y - off) * (vAt.y - off));
  float torn = valueNoise(vec3(vAt.x * 35.0 - uTime * 6.0, uTime * 3.0, 4.0));
  float whole = mix(1.0, smoothstep(uPaid * 0.7, uPaid * 0.7 + 0.15, torn), loose);
  // Light runs along it to the anchor, faster under a stronger pull.
  float run = pow(0.5 + 0.5 * sin(vAt.x * 40.0 - uTime * (14.0 + 26.0 * uPull)), 4.0);
  float light = uPull * (0.7 + 0.6 * run) * smoothstep(0.0, 0.03, vAt.x);
  outColor = vec4(mix(PALE, AMBER, loose) * across * whole * light * uGain, 1.0);
}
