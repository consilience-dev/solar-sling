precision highp float;

uniform vec3 uToMiddle;
uniform float uPixel;

#include <relativity>
#include <world_air>

in vec3 vRay;
in float vDoppler;
out vec4 outColor;

// The air beyond the edge of the ground, seen against the sky.
void main() {
  vec3 ray = normalize(vRay);
  float middle = dot(uToMiddle, ray);
  vec3 off = ray * middle - uToMiddle;
  // Looking up from within the air, its thickest part is where the eye is.
  float eye = length(uToMiddle);
  bool isUp = middle < 0.0;
  if (isUp) off = -uToMiddle;
  float b = length(off);
  float pixel = max(middle, 0.0) * uPixel + 1e-7;
  float cover = clamp((1.0 - b) / pixel + 0.5, 0.0, 1.0);
  float height = max(b - 1.0, 0.0);
  // From far away the air is thinner than a pixel. It then spreads over one and keeps its light.
  float thick = sqrt(uAir.y * uAir.y + 0.5 * pixel * pixel);
  float edge = AIR_TOP * thick;
  float air = uAir.x * sqrt(6.2832 / uAir.y) * exp(-height / thick) * uAir.y / thick;
  // The limit is there because tanh of a large number is no number on some graphics cards.
  // Only what lies ahead of the eye: half of the air at the level of the eye, all of it far off, a little overhead.
  float ahead = isUp ? 0.5 * waMass(-middle / eye) / waMass(0.0) : 0.5 + 0.5 * tanh(min(1.2 * middle / sqrt(2.0 * thick), 9.0));
  air *= ahead;
  float haze = AIR_HAZE * exp(-height / (AIR_TOP * 0.28 * thick)) * ahead;
  float fade = 1.0 - smoothstep(0.5 * edge, edge, height);
  vec3 n = off / b;
  float high = dot(n, uSunDir);
  float small = min(1.0, 3.1416 / (pixel * pixel));
  vec3 color = waGlow(-ray, high) * uAirColor * (1.0 - exp(-air) + haze) * AIR_LIGHT * fade * small;
  if (uRelBeta > 0.0) color = relSurface(color, 5800.0, vDoppler);
  float veil = (1.0 - exp(-air)) * 0.7 * fade * small;
  outColor = vec4(color, veil) * (1.0 - cover);
}
