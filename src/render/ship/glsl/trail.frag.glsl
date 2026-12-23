precision highp float;
#include <ship-common>
uniform float uTime;
uniform float uSpeed; // beta
uniform float uBoost;
uniform float uLength;
in vec2 vUv;
in float vRibbon;
in float vFade;
out vec4 outColor;
void main() {
  float t = vUv.x;
  float x = abs(vUv.y);
  float s = t * uLength;
  float life = pow(1.0 - t, 1.5);
  // Long painted filaments that stream backwards.
  float flow = shipFbm(vec3(s * 1.1 - uTime * 7.0, vUv.y * 2.6 + vRibbon * 5.0, vRibbon * 3.0));
  float wisps = smoothstep(0.28, 0.72, flow);
  float body = exp(-x * x * 4.5) * (1.0 - smoothstep(0.75, 1.0, x));
  float core = exp(-x * x * 26.0) * pow(1.0 - t, 2.6);
  float streaks = mix(1.0, wisps * 1.5, smoothstep(0.0, 0.25, t));
  vec3 cool = mix(vec3(0.0, 0.42, 0.8), vec3(0.03, 0.3, 1.5), uSpeed);
  vec3 tail = mix(vec3(0.03, 0.08, 0.6), vec3(0.26, 0.05, 1.1), uSpeed);
  vec3 c = mix(cool, tail, smoothstep(0.1, 0.85, t)) * body * life * streaks;
  c += mix(vec3(0.5, 1.3, 1.5), vec3(2.2, 2.7, 3.4), uSpeed) * core * (0.8 + 0.4 * flow);
  // A deep blue skirt gives the trail an edge against bright skies.
  c *= mix(1.0, 0.45, smoothstep(0.35, 0.8, x));
  float gain = vFade * (0.3 + 1.25 * uSpeed) * (1.0 + uBoost * 0.8);
  c *= gain;
  // Some coverage as well as light, so the trail still shows over a bright star.
  outColor = vec4(c, clamp(body * life * streaks * vFade * (0.8 + 0.8 * uSpeed), 0.0, 0.92));
}
