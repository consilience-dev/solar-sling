// The glare of a white dwarf: a tight bright skirt, a wide soft light, and thin rays that turn slowly.
#include <common>
#include <noise>
uniform float uTime;
uniform vec3 uColor;
in vec2 vP;
in float vAway;
out vec4 outColor;

float rays(float turn, float count, float drift) {
  float at = turn / 6.2831853 * count + drift;
  float i = floor(at);
  float a = hash11(mod(i, count));
  float b = hash11(mod(i + 1.0, count));
  float f = fract(at);
  return pow(mix(a, b, f * f * (3.0 - 2.0 * f)), 5.0);
}

void main() {
  float r = length(vP);
  float edge = r / WIDE;
  if (edge > 1.0) discard;
  float turn = atan(vP.y, vP.x) + 3.14159265;
  float out1 = max(r - 0.97, 0.0);
  float skirt = exp(-out1 * 5.5) * 1.3;
  float wide = 0.3 / (1.0 + 1.8 * out1 + 1.3 * out1 * out1);
  float fan = rays(turn, 46.0, uTime * 0.11) + 0.7 * rays(turn, 29.0, -uTime * 0.07);
  float light = skirt + wide * (0.55 + 1.3 * fan);
  light *= smoothstep(1.0, 0.45, edge) * step(0.5, r);
  // A ship right over it needs to see where it flies.
  light *= mix(0.05, 1.0, smoothstep(1.7, 5.5, vAway));
  outColor = vec4(uColor * light, 1.0);
}
