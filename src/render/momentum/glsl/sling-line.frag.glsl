#include <common>
#include <noise>
uniform float uTime;
uniform float uPull;
uniform float uPaid; // 0 at its first length, 1 where it parts
uniform float uSlips; // 1 while it pays out
uniform float uFallen; // of a parted line, 0 to 1
uniform float uFresh; // 1 for the moment that it parts in, then 0
uniform float uBreak; // where it gives, as a share of its length from the ship
uniform float uGain;
in vec2 vAt;
out vec4 outColor;

const vec3 PALE = vec3(0.72, 1.0, 1.0);
const vec3 AMBER = vec3(1.0, 0.3, 0.015);
const vec3 HOT = vec3(1.0, 0.9, 0.75);

void main() {
  bool isParted = uFallen > 0.0;
  // Just before it parts, its threads come loose.
  float loose = isParted ? 1.0 : smoothstep(0.55, 1.0, uPaid) * uSlips;
  float off = (valueNoise(vec3(vAt.x * 60.0, uTime * 9.0, 0.0)) - 0.5) * 1.2 * loose;
  float across = exp(-(3.5 + 3.0 * loose) * (vAt.y - off) * (vAt.y - off));
  // Light runs along it to the anchor, faster under a stronger pull. As it pays out, light runs out of the ship.
  float run = pow(0.5 + 0.5 * sin(vAt.x * 40.0 - uTime * (14.0 + 26.0 * uPull)), 4.0);
  float light = max(uPull, uSlips) * (0.7 + 0.6 * run) * smoothstep(0.0, 0.03, vAt.x);
  if (isParted) {
    // Both ends shrink back, one to the ship and one to the knot, with a spark at each.
    float gone = 1.0 - pow(1.0 - uFallen, 3.0);
    float left = vAt.x < uBreak ? uBreak * (1.0 - 0.6 * gone) - vAt.x : vAt.x - mix(uBreak, 1.0, 0.8 * gone);
    if (left < 0.0) discard;
    light = (1.0 - uFallen) * (1.4 + 1.2 * uFresh + 3.0 * exp(-left / uBreak * 9.0));
  }
  vec3 color = isParted ? mix(AMBER, HOT, uFresh) : mix(PALE, AMBER, uSlips);
  outColor = vec4(color * across * light * uGain, 1.0);
}
