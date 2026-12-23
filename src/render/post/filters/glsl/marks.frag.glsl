// One texel per block. What the gameplay overlay puts there: (palette index, coverage, peak opacity), all 0..1.
uniform sampler2D tOverlay;
uniform vec2 uCell; // one block, in uv
uniform vec3 uPalette[COLORS]; // linear
out vec4 outColor;

#include <common>
#include <oklab>

const int TAPS = 6;

void main() {
  vec2 corner = floor(gl_FragCoord.xy) * uCell;
  vec4 strongest = vec4(0.0);
  float coverage = 0.0;
  for (int y = 0; y < TAPS; y++) {
    for (int x = 0; x < TAPS; x++) {
      vec4 m = textureLod(tOverlay, corner + (vec2(x, y) + 0.5) / float(TAPS) * uCell, 0.0);
      coverage += m.a;
      if (m.a > strongest.a) strongest = m;
    }
  }
  if (strongest.a < 0.02) {
    outColor = vec4(0.0);
    return;
  }
  vec3 c = strongest.rgb / strongest.a;
  c = oklab(c / max(1.0, max(c.r, max(c.g, c.b))));
  int best = 0;
  float distance = 1e9;
  for (int i = 0; i < COLORS; i++) {
    vec3 d = oklab(uPalette[i]) - c;
    if (dot(d, d) < distance) {
      distance = dot(d, d);
      best = i;
    }
  }
  outColor = vec4(float(best) / 255.0, coverage / float(TAPS * TAPS), strongest.a, 1.0);
}
