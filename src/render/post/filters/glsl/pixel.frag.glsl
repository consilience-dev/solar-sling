// One texel per block: the world in the region's colours with a 4x4 ordered dither, then the gameplay marks.
uniform sampler2D tWorld;
uniform sampler2D tMarks;
uniform vec2 uCell; // one block, in uv
uniform vec3 uPalette[COLORS]; // linear
uniform float uGlint; // how far the brightest spot of a block takes it over
uniform float uCalm; // penalty on dithering between very different colours
uniform float uChroma;
uniform vec2 uLine; // coverage that always draws, coverage that draws on a line
uniform float uFaint; // opacity below which marks start to dissolve
out vec4 outColor;

#include <common>
#include <oklab>

const int TAPS = 4;
const float BAYER[16] = float[16](
  0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0
);

vec3 blockColor(vec2 corner) {
  vec3 sum = vec3(0.0);
  vec3 top = vec3(0.0);
  float peak = -1.0;
  for (int y = 0; y < TAPS; y++) {
    for (int x = 0; x < TAPS; x++) {
      vec2 uv = corner + (vec2(x, y) + 0.5) / float(TAPS) * uCell;
      vec3 c = srgbToLinear(textureLod(tWorld, uv, 0.0).rgb);
      sum += c;
      if (luminance3(c) > peak) {
        peak = luminance3(c);
        top = c;
      }
    }
  }
  vec3 mean = sum / float(TAPS * TAPS);
  // A lone star is smaller than a block. Averaging would erase it.
  return mix(mean, top, smoothstep(0.02, 0.2, peak - luminance3(mean)) * uGlint);
}

/** Picks the pair of colours whose mix comes closest, then one of the two by the dither pattern. */
int quantise(vec3 linear, float threshold) {
  vec3 c = oklab(linear);
  c.yz *= uChroma;
  vec3 lab[WORLD];
  int near = 0;
  float best = 1e9;
  for (int i = 0; i < WORLD; i++) {
    lab[i] = oklab(uPalette[i]);
    vec3 d = lab[i] - c;
    if (dot(d, d) < best) {
      best = dot(d, d);
      near = i;
    }
  }
  int other = near;
  float share = 0.0;
  for (int i = 0; i < WORLD; i++) {
    if (i == near) continue;
    vec3 span = lab[i] - lab[near];
    float length2 = max(dot(span, span), 1e-6);
    float t = clamp(dot(c - lab[near], span) / length2, 0.0, 0.5);
    vec3 d = lab[near] + t * span - c;
    float cost = dot(d, d) + uCalm * length2 * t;
    if (cost < best) {
      best = cost;
      other = i;
      share = t;
    }
  }
  return threshold < share ? other : near;
}

/** Keeps a thin line exactly one block wide where it straddles two. */
bool drawsMark(ivec2 cell, vec4 mark, float threshold) {
  if (mark.b * (1.0 + uFaint) <= threshold * uFaint + 0.02) return false;
  if (mark.g >= uLine.x) return true;
  if (mark.g < uLine.y) return false;
  float left = texelFetch(tMarks, max(cell - ivec2(1, 0), 0), 0).g;
  float right = texelFetch(tMarks, cell + ivec2(1, 0), 0).g;
  float below = texelFetch(tMarks, max(cell - ivec2(0, 1), 0), 0).g;
  float above = texelFetch(tMarks, cell + ivec2(0, 1), 0).g;
  bool upright = abs(2.0 * mark.g - left - right) > abs(2.0 * mark.g - below - above);
  return upright ? mark.g > left && mark.g >= right : mark.g > below && mark.g >= above;
}

void main() {
  ivec2 cell = ivec2(gl_FragCoord.xy);
  float threshold = (BAYER[(cell.y & 3) * 4 + (cell.x & 3)] + 0.5) / 16.0;
  vec4 mark = texelFetch(tMarks, cell, 0);
  int index = drawsMark(cell, mark, threshold)
    ? int(mark.r * 255.0 + 0.5)
    : quantise(blockColor(vec2(cell) * uCell), threshold);
  outColor = vec4(linearToSrgb(uPalette[index]), 1.0);
}
