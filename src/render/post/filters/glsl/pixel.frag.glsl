// One texel per block: the world in the region's colours with a 4x4 ordered dither, then the gameplay marks.
uniform sampler2D tWorld;
uniform sampler2D tMarks;
uniform vec2 uCell; // one block, in uv
uniform vec3 uPalette[COLORS]; // linear
uniform vec2 uStar; // brightness over its block at which a star shows, and is at full strength
uniform float uGlint; // how far the brightest spot of a block takes it over
uniform float uCrisp;
uniform float uCalm; // penalty on dithering between very different colours
uniform float uFlat; // smallest share of a second colour that is dithered in
uniform float uChroma;
uniform vec2 uLine; // coverage that always draws, coverage that draws on a line
uniform float uFaint; // opacity below which marks start to dissolve
out vec4 outColor;

#include <common>
#include <oklab>

const int TAPS = 4;
const float LONE = 5.0; // a star lights at most this many taps
const float BAYER[16] = float[16](
  0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0
);

vec3 blockColor(vec2 corner) {
  vec3 tap[TAPS * TAPS];
  vec3 top = vec3(0.0);
  float peak = -1.0;
  float mean = 0.0;
  for (int i = 0; i < TAPS * TAPS; i++) {
    vec2 uv = corner + (vec2(i % TAPS, i / TAPS) + 0.5) / float(TAPS) * uCell;
    tap[i] = srgbToLinear(textureLod(tWorld, uv, 0.0).rgb);
    float l = luminance3(tap[i]);
    mean += l / float(TAPS * TAPS);
    if (l > peak) {
      peak = l;
      top = tap[i];
    }
  }
  // A star is smaller than a block. A bright one takes the block over, a faint one is left out,
  // because an average of star and sky is just a dirty speck.
  vec4 all = vec4(0.0);
  vec4 rest = vec4(0.0);
  for (int i = 0; i < TAPS * TAPS; i++) {
    all += vec4(tap[i], 1.0);
    if (luminance3(tap[i]) <= mean * 1.15 + 0.002) rest += vec4(tap[i], 1.0);
  }
  vec3 c = all.rgb / all.a;
  if (all.a - rest.a <= LONE) {
    vec3 sky = rest.rgb / max(rest.a, 1.0);
    c = mix(sky, top, uGlint * smoothstep(uStar.x, uStar.y, peak - luminance3(sky)));
  }
  // Crisper than the picture around it, so the ship and planet rims hold their outline.
  vec2 centre = corner + 0.5 * uCell;
  vec3 around = 0.25 * (
    srgbToLinear(textureLod(tWorld, centre + vec2(1.5, 0.0) * uCell, 0.0).rgb) +
    srgbToLinear(textureLod(tWorld, centre - vec2(1.5, 0.0) * uCell, 0.0).rgb) +
    srgbToLinear(textureLod(tWorld, centre + vec2(0.0, 1.5) * uCell, 0.0).rgb) +
    srgbToLinear(textureLod(tWorld, centre - vec2(0.0, 1.5) * uCell, 0.0).rgb)
  );
  return clamp(c + uCrisp * (c - around), 0.5 * c, 1.5 * c + 0.02);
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
  return share > uFlat && threshold < share ? other : near;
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
