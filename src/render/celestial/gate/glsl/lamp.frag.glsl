#include <relativity>
uniform float uTime;
uniform float uOpen;
uniform float uCharge;
uniform float uPix;
uniform vec3 uState;
uniform vec3 uStar;
in vec3 vLamp;
in vec2 vAt;
in float vShift;
out vec4 outColor;

void main() {
  // Brightest along its middle, as a tube of light is.
  float across = 1.0 - abs(2.0 * vAt.y - 1.0);
  float core = 0.35 + 0.65 * smoothstep(0.0, 0.7, across);
  vec3 c;
  if (vLamp.x < 0.5) {
    float beat = mix(0.82 + 0.18 * sin(uTime * 2.2), 1.0, uOpen);
    c = uState * 2.1 * beat;
  } else if (vLamp.x < 1.5) {
    // One cell after the other fills, and the one that is filling flickers.
    float lit = clamp((uCharge - vLamp.y) * 40.0 + 0.5, 0.0, 1.0) * step(0.001, uCharge);
    float filling = lit * (1.0 - lit) * 4.0;
    lit = max(lit, uOpen);
    c = mix(uState * 0.05 + 0.004, mix(uStar, uState, uOpen) * 2.4, lit) + uStar * filling * (1.0 + sin(uTime * 31.0));
  } else {
    float run = pow(fract(vLamp.y * 6.0 - uTime * 0.9), 5.0);
    c = uState * (0.15 + 3.2 * run * uOpen);
  }
  // From afar it is thinner than a pixel, and has to be as much brighter to be seen.
  float far = 1.0 + min(uPix * 90.0, 5.0);
  c *= core * vLamp.z * far;
  if (uRelBeta > 0.0) c = relSurface(c, 5800.0, vShift);
  outColor = vec4(c, 1.0);
}
