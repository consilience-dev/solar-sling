// A piece of bare stone that fits onto itself on all sides: its slope both ways, its height and its pits.
uniform float uSize;
out vec4 outColor;
float dice(ivec2 p, int wide, uint salt) {
  p = ((p % wide) + wide) % wide;
  uint h = uint(p.x) * 374761393u ^ uint(p.y) * 668265263u ^ salt * 1274126177u;
  h = (h ^ (h >> 13)) * 1103515245u;
  h = (h ^ (h >> 16)) * 1664525u;
  return float((h ^ (h >> 15)) >> 8) / 16777216.0;
}
float lump(vec2 at, int wide, uint salt) {
  vec2 p = at * float(wide), c = floor(p), f = p - c;
  ivec2 i = ivec2(c);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(dice(i, wide, salt), dice(i + ivec2(1, 0), wide, salt), f.x),
             mix(dice(i + ivec2(0, 1), wide, salt), dice(i + ivec2(1, 1), wide, salt), f.x), f.y) * 2.0 - 1.0;
}
// Distance to the nearest and to the next of scattered points: broken pieces.
vec2 pieces(vec2 at, int wide, uint salt) {
  vec2 p = at * float(wide);
  ivec2 i = ivec2(floor(p));
  vec2 best = vec2(9.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 c = i + ivec2(x, y);
    float d = distance(p, vec2(c) + 0.15 + 0.7 * vec2(dice(c, wide, salt), dice(c, wide, salt + 7u)));
    if (d < best.x) best = vec2(d, best.x); else best.y = min(best.y, d);
  }
  return best;
}
float height(vec2 at) {
  vec2 bent = at + 0.02 * vec2(lump(at, 9, 1u), lump(at, 9, 2u));
  float h = 0.0, a = 0.5;
  int wide = 5;
  for (int k = 0; k < 6; k++) {
    h += a * (0.55 * abs(lump(bent, wide, uint(k) + 10u)) + 0.35 * lump(bent, wide + wide / 3, uint(k) + 30u));
    wide = wide * 2 + 1;
    a *= 0.56;
  }
  vec2 big = pieces(bent, 11, 50u), small = pieces(bent, 34, 60u);
  h += 0.16 * smoothstep(0.0, 0.3, big.y - big.x) * dice(ivec2(floor(bent * 11.0)), 11, 70u);
  h -= 0.13 * smoothstep(0.35, 0.1, small.x) * step(0.55, lump(at, 7, 80u) * 0.5 + 0.7);
  return h;
}
void main() {
  vec2 at = gl_FragCoord.xy / uSize;
  float e = 0.75 / uSize;
  vec2 slope = vec2(height(at + vec2(e, 0)) - height(at - vec2(e, 0)), height(at + vec2(0, e)) - height(at - vec2(0, e))) / (2.0 * e);
  outColor = vec4(clamp(slope * SLOPE * 0.5 + 0.5, 0.0, 1.0), clamp(height(at) + 0.35, 0.0, 1.0), 1.0);
}
