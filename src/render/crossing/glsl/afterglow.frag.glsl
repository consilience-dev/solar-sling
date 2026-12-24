#include <common>
#include <noise>
#include <relativity>
uniform float uDust;   // 0 to 1
uniform vec3 uSide;    // axes across the course
uniform vec3 uHigh;
uniform vec3 uGalaxy;  // the plane of the galaxy's dust is square to this
in vec3 vRay;
out vec4 outColor;

// The mottles keep their place in the sky while the canopy's scale changes. Each size of them gives way to the next.
float mottles(vec2 at) {
  float size = log2(uRelSeen);
  float step = floor(size);
  float f = size - step;
  vec2 p = at * MOTTLE.x * exp2(f);
  float fine = fbm(p + 13.7 * step, 3);
  float wide = fbm(0.5 * p + 13.7 * (step + 1.0), 3);
  // Two sizes together are flatter than one, so the contrast is kept up between them.
  return (2.0 * mix(fine, wide, f) - 1.0) / length(vec2(f, 1.0 - f));
}

// Even steps in temperature, because the light spans more than a screen or an eye can.
vec3 glow(float tempK) {
  return pow(relBlackbodyTexel(tempK).rgb, vec3(1.6)) * smoothstep(SIGHT.x, SIGHT.y, log(tempK));
}

void main() {
  vec3 seen = normalize(vRay);
  float D = relDopplerApparent(seen);
  vec2 h = relHalves(seen);
  // The sky as a flat map with the course in the middle: tangents of half the angle.
  vec2 at = vec2(dot(seen, uSide), dot(seen, uHigh)) / max(h.x, 1e-3);
  float n = mottles(at);
  vec3 light = LIGHT.x * glow(TEMP_K.x * D * (1.0 + MOTTLE.y * n)) * max(0.25, 1.0 + MOTTLE.z * n);
  if (uDust > 0.0) {
    float high = dot(relUnaberrate(seen), uGalaxy) / BAND;
    float lanes = smoothstep(0.25, 0.75, fbm(at * vec2(4.0, 11.0) * uRelSeen / 16.0 + 5.1, 3));
    light += uDust * LIGHT.y * exp(-high * high) * (0.35 + lanes) * glow(TEMP_K.y * D);
  }
  outColor = vec4(light, 0.0);
}
