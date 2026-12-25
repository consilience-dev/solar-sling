// A galaxy with thickness: the disc is marched through, so dust stands in front of what is behind it,
// and the near side is nearer than the far side. Colour is added, alpha is how much of the sky behind is hidden.
precision highp int;
#include <common>
#include <relativity>
#include <deephash>
uniform sampler2D uMap;
uniform sampler2D uGrain; // fine threads, repeating
uniform mat3 uFrame;      // columns: the axes of the disc, the middle one its pole
uniform vec3 uEye;        // the ship, from the heart of the galaxy, in radii of its disc and in its axes
uniform float uFade;
uniform float uGain;
uniform float uPoints;    // 0 for one so far away that no star shows by itself
uniform vec3 uOld;
uniform vec3 uYoung;
uniform vec3 uRed;
in vec3 vRay;
out vec4 outColor;

// Stars one by one, at the size that shows at this distance: closer, those seen stay and fainter ones come out.
vec3 points(vec2 p, float px, vec2 flat2, float slope, vec3 warm, vec3 blue, float share) {
  float level = log2(1.0 / (px * STAR_CELL));
  vec3 sum = vec3(0.0);
  for (int i = 0; i < STAR_SIZES; i++) {
    float l = floor(level) - float(i);
    float f = exp2(l);
    vec2 g = p * f;
    ivec2 c = ivec2(floor(g));
    vec4 h = hash4(ivec3(c, int(l) + 40));
    if (h.z > 0.55) continue;
    vec2 off = (g - vec2(c) - 0.25 - 0.5 * h.xy) / (f * px);
    // Round to the eye, however flat the disc is seen.
    float r = length(vec2(dot(off, vec2(-flat2.y, flat2.x)), dot(off, flat2) * slope));
    float grown = i == 0 ? fract(level) : 1.0;
    float bright = (0.15 + 2.2 * pow(h.w, 6.0)) * (1.0 + 0.7 * float(i));
    sum += grown * bright * exp(-r * r * 1.1) * mix(warm, blue, step(h.z, 0.55 * share));
  }
  return sum;
}

// Threads along the arms, finer than the map holds. The first number of the look-up runs along an arm and the second
// across it, both with the logarithm of the distance, so they keep their shape near the heart and far out.
// `many` has to be whole, or a seam shows.
float threads(vec2 p, float r, float px, float many, float shift) {
  float turn = atan(p.y, p.x), out1 = log(r);
  vec2 uv = many / 6.2832 * vec2(turn + PITCH * out1, out1 / PITCH - turn);
  float lod = log2(max(float(textureSize(uGrain, 0).x) * many / (6.2832 * PITCH * r) * px, 1e-4));
  return textureLod(uGrain, uv + shift, max(lod, 0.0)).z;
}

void main() {
  vec3 seen = normalize(vRay);
  vec3 d = relUnaberrate(seen) * uFrame;
  // The angle that one pixel covers here.
  float pixel = max(length(dFdx(d)), length(dFdy(d)));
  float along = -dot(uEye, d);
  vec3 closest = uEye + d * along;
  float miss = length(closest);
  // The slope of the picture on the disc, taken before anything is skipped.
  float steep = abs(d.y) < 0.02 ? (d.y < 0.0 ? -0.02 : 0.02) : d.y;
  float cross0 = -uEye.y / steep;
  vec2 mid = uEye.xz + d.xz * cross0;
  float px = max(cross0, 0.01) * pixel;
  // Footprint of a pixel on the disc: longer the flatter the disc is seen.
  vec2 flat2 = normalize(d.xz + 1e-5);
  vec2 gx = vec2(-flat2.y, flat2.x) * px / (2.0 * REACH);
  vec2 gy = flat2 * px / max(abs(d.y), 0.05) / (2.0 * REACH);
  if (miss > REACH || along < -REACH) discard;

  vec3 light = vec3(0.0);
  vec3 through = vec3(1.0);
  // The bulge is a ball: some of it stands before the disc, the rest behind.
  float ball = length(closest * vec3(1.0, 1.35, 1.0));
  float swell = 0.62 * exp(-ball * 15.0) + 2.4 * exp(-ball * 60.0) + 0.15 * exp(-ball * 6.0) + 0.012 * exp(-ball * 2.6);
  float before = smoothstep(-0.12, 0.12, cross0 - along);
  light += uOld * swell * before;
  if (cross0 > 0.0 && length(mid) < REACH) {
    // Sheets of the disc, near to far: dust, then the young stars with a little dust among them, then old stars.
    // They slide over each other as the ship moves. Fine light is on one sheet only, or it would be seen three times.
    float side = sign(uEye.y);
    vec2 slide = clamp(-d.xz / steep, -9.0, 9.0) * THIN * side;
    // Flat to the eye there is more of everything in the way.
    float slant = min(1.0 / abs(steep), 4.0);
    float out1 = max(length(mid), 0.02);
    float wide = px / sqrt(max(abs(d.y), 0.1));
    float fine = 0.55 * threads(mid, out1, wide, 5.0, 0.1) + 0.45 * threads(mid, out1, wide, 13.0, 0.6);
    // Nothing is torn at the very heart, where the old stars are.
    fine = mix(0.35, fine, smoothstep(0.05, 0.3, out1));
    for (int i = 0; i < 3; i++) {
      vec2 p = mid - slide * (1.0 - float(i));
      float r = length(p);
      vec4 m = textureGrad(uMap, p / (2.0 * REACH) + 0.5, gx, gy);
      float end = smoothstep(REACH, 0.5 * REACH, r);
      float disc = exp(-4.0 * r) * end, skirt = exp(-1.35 * r) * end;
      vec3 tint = mix(uOld, vec3(0.86, 0.84, 0.95) * luminance3(uOld), smoothstep(0.12, 0.55, r));
      vec3 glow = tint * m.r * m.r * 0.5 * disc * sqrt(slant);
      float share = i == 1 ? 1.0 : 0.0;
      glow += share * ((SILK.x + SILK.y * fine * fine) * uYoung * (m.g * m.g * YOUNG_MOST * skirt) * 0.95 + uRed * (m.a * m.a * RED_MOST * skirt) * 1.1);
      vec3 pass = exp(-vec3(0.68, 1.0, 1.45) * ((SOOT.x + SOOT.y * fine) * m.b * DUST_MOST * (i == 0 ? 0.72 : i == 1 ? 0.28 : 0.0) * DUST * exp(-0.6 * r) * sqrt(slant)));
      through *= pass;
      light += through * glow;
    }
  }
  light += through * uOld * swell * (1.0 - before);
  float rim = length(mid);
  if (uPoints > 0.0 && cross0 > 0.0 && rim < REACH) {
    vec4 m = textureGrad(uMap, mid / (2.0 * REACH) + 0.5, gx * 6.0, gy * 6.0);
    float many = m.g * m.g * YOUNG_MOST * exp(-1.55 * rim) + 0.6 * exp(-3.1 * rim);
    light += uPoints * STAR_GAIN * sqrt(many) * mix(vec3(1.0), through, 0.6) * points(mid, px, flat2, max(abs(d.y), 0.2), uOld, uYoung, m.g) * smoothstep(REACH, 0.7 * REACH, rim);
  }
  float dense = luminance3(light);
  // So many stars together hide what is behind them.
  float cover = cross0 > 0.0 ? smoothstep(0.95, 0.4, rim) : 0.0;
  float left = luminance3(through) * exp(-HIDE * dense) * (1.0 - 0.92 * cover);
  light = relSurface(light, HEAT, relDopplerApparent(seen));
  outColor = vec4(uFade * uGain * light, uFade * (1.0 - left));
}
