// Where a ray meets the star, or how close it comes. Lengths are in radii of the star, seen from its middle.
struct Meet {
  bool isHit;
  float way;  // from the eye
  vec3 at;
  vec3 out1;  // unit, square to the surface
  float gap;  // of a ray that misses: how high over the surface it passes
  float pull; // at the surface, 1 for a ball
};

#ifdef TIDE
uniform vec4 uTide;     // to the other star (unit, world), and how far
uniform vec3 uTideAxis; // the two turn about it
uniform vec2 uTideSum;  // the other's mass over its own, and the sum on the surface
uniform float uTideNeck; // it ends here toward the other star
uniform float uTideFar; // the farthest point of the surface

// The sum of both pulls and of the turning, and its slope.
vec4 tideSum(vec3 p) {
  float q = uTideSum.x, d = uTide.w;
  vec3 other = p - uTide.xyz * d;
  float r = length(p), s = length(other);
  float spin = (1.0 + q) / (d * d * d);
  vec3 arm = p - uTide.xyz * d * q / (1.0 + q);
  arm -= uTideAxis * dot(arm, uTideAxis);
  float sum = 1.0 / r + q / s + 0.5 * spin * dot(arm, arm);
  return vec4(-p / (r * r * r) - q * other / (s * s * s) + spin * arm, sum);
}
// About how far outside the surface a place is.
float tideGap(vec3 p, out vec4 sum) {
  // Past the neck the other star's own pull would count as this one's body, and far out the turning would.
  float past = length(p) - uTideFar;
  sum = tideSum(p);
  float gap = (uTideSum.y - sum.w) / max(length(sum.xyz), 0.05);
  gap = past > 0.0 ? max(gap, past) : gap;
  return max(gap, dot(p, uTide.xyz) - uTideNeck);
}
#endif

Meet meetStar(vec3 eye, vec3 ray) {
  Meet m;
  float middle = -dot(eye, ray);
  vec3 off = eye + ray * middle;
  float b = length(off);
  m.pull = 1.0;
#ifdef TIDE
  float room = uTideFar * 1.002;
  if (b < room && middle > -room) {
    float half1 = sqrt(room * room - b * b);
    float t = max(middle - half1, 0.0), last = middle + half1;
    float least = 1e3, at = t, before = t;
    vec4 sum;
    for (int i = 0; i < 48; i++) {
      float gap = tideGap(eye + ray * t, sum);
      if (gap < least) { least = gap; at = t; }
      if (gap < 0.0004 || t > last) break;
      // Near the neck the slope is so small that the guess would leap through the star.
      before = t;
      t += clamp(gap * 0.72, 0.0004, 0.09);
    }
    if (least < 0.0) {
      float inside = at;
      for (int i = 0; i < 7; i++) {
        at = 0.5 * (before + inside);
        if (tideGap(eye + ray * at, sum) > 0.0) before = at;
        else inside = at;
      }
    }
    m.way = at;
    m.at = eye + ray * at;
    tideGap(m.at, sum);
    m.pull = length(sum.xyz);
    m.out1 = -sum.xyz / max(m.pull, 1e-4);
    m.isHit = least < 0.0012;
    m.gap = 0.0;
    if (m.isHit) return m;
  }
#endif
  float deep = 1.0 - b * b;
#ifdef TIDE
  // A miss: how far its nearest place is above the surface under it, without the steps of the search above.
  m.isHit = false;
  m.way = max(middle, 0.0);
  m.at = middle > 0.0 ? off : eye;
  float far = length(m.at);
  m.out1 = m.at / max(far, 1e-4);
  float r = 1.0;
  for (int i = 0; i < 4; i++) {
    vec4 sum = tideSum(m.out1 * r);
    r = clamp(r + (sum.w - uTideSum.y) / max(-dot(sum.xyz, m.out1), 0.3), 0.7, uTideFar);
  }
  m.gap = max(far - r, 0.0);
  return m;
#endif
  m.isHit = deep > 0.0 && middle > 0.0;
  m.way = middle - sqrt(max(deep, 0.0));
  m.at = m.isHit ? eye + ray * m.way : middle > 0.0 ? off : eye;
  m.out1 = normalize(m.at);
  m.gap = max(length(m.at) - 1.0, 0.0);
  return m;
}
