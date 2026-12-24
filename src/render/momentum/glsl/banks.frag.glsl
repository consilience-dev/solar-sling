#include <common>
uniform float uGain;
uniform float uBand;     // light of the galaxy's band
uniform sampler2D tBand; // its picture, see band.frag.glsl
in vec3 vLight;
in vec3 vDir;
out vec4 outColor;

void main() {
  vec3 d = normalize(vDir);
  vec3 light = vLight * uGain;
  if (abs(d.y) < BAND_REACH) {
    vec2 at = vec2(atan(d.x, -d.z) / TAU, 0.5 + 0.5 * d.y / BAND_REACH);
    // Without smaller copies there is nothing to choose between, so the jump behind the ship leaves no seam.
    light += textureLod(tBand, at, 0.0).rgb * uBand;
  }
  outColor = vec4(light, 1.0);
}
