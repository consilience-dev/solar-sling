precision highp float;
precision highp int;
// Two black holes that bend each other's light. A ray goes past the one it comes to first, from there along a straight
// line past the other, and out. Each of the two bends is looked up whole (paths.glsl), with no steps. That is right as
// long as the two do not nearly touch. Lengths are in horizon radii of the first hole, from the middle of the pair.
uniform mat4 uUnproject;    // clip space to directions, world axes
uniform vec3 uEye;
uniform float uPixel;       // size of a pixel, rad
uniform vec2 uReach;        // the bending fades out between these angles from the middle, rad
uniform vec3 uToMiddle;     // unit vector from the eye
uniform vec4 uHoles[2];     // where, and radius of the horizon
uniform mat3 uToLocal[2];   // world to the axes of each one's disc
uniform vec3 uInks[6];      // three colours of gas for each
uniform vec3 uRing[2];      // light that went round one of them more than once
uniform mat3 uToOrbit;      // world to the plane they go round in: x from the first to the second, z the axis
uniform float uOrbitTurn;   // how far that x has gone round, in turns
uniform float uApart;
uniform float uBalance;     // the first one's way to the middle, as a share of the distance
uniform float uWide;        // one distance between the two, in the lengths of the pattern of the gas
uniform float uWideGain;    // light of the wide ring
uniform float uRadius;      // of the first horizon, in the lengths of the scene
uniform mat4 uToClip;
in vec2 vAt;
out vec4 outColor;
#include <hole_paths>
#include <hole_gas>
#include <hole_cross>
#include <hole_sky>

const float RING_IN = 1.62, RING_OUT = 4.3;   // edges of the wide ring, in distances between the two
const float RING_LEAST = 1.05;                // its threads never stray in farther than this

// The way of one ray past one hole.
struct Pass {
  Path path;
  vec3 e1, e2;      // the plane of the ray, axes of the disc
  vec3 start;       // where it was taken up, from the hole, in its own horizon radii
  float end, ahead, px;
  float first, tilt;
  vec2 r;           // where it goes through the disc: how far from the hole
  vec3 inTo, outOf; // the two straight lines meet here
  vec3 from, dir;   // the line it goes on along
};

Pass passBy(int i, vec3 from, vec3 dir) {
  Pass s;
  vec3 at = uHoles[i].xyz;
  float h = uHoles[i].w;
  vec3 p = (from - at) / h;
  float away = max(length(p), LEAST_DISTANCE);
  s.start = uToLocal[i] * normalize(p) * away;
  vec3 d = uToLocal[i] * dir;
  s.e1 = s.start / away;
  float facing = -dot(d, s.e1);
  vec3 side = d + facing * s.e1;
  float sine = max(length(side), 1e-5);
  s.e2 = side / sine;
  float farthest = away / sqrt(1.0 - 1.0 / away);
  float b = clamp(sine * farthest, 0.02, farthest);
  standAt(away);
  s.path = pathOf(b, atan(facing, sine));
  s.end = endOf(s.path);
  s.ahead = step(0.0, facing);
  s.px = max(farthest * uPixel, 1e-5);
  s.tilt = length(vec2(s.e1.z, s.e2.z));
  s.first = atan(-s.e1.z, s.e2.z);
  if (s.first <= 0.0) s.first += PI;
  s.r = 1.0 / vec2(max(along(s.path, s.first), 0.03), max(along(s.path, s.first + PI), 0.03));
  // The line it leaves along passes the hole as far off as it came.
  float near = dot(at - from, dir);
  if (isLost(s.path)) {
    s.dir = dir;
    s.from = from;
    s.inTo = from + dir * max(near, 0.0);
    s.outOf = s.inTo;
    return s;
  }
  s.dir = normalize((cos(s.end) * s.e1 + sin(s.end) * s.e2) * uToLocal[i]);
  vec3 off = (sin(s.end) * s.e1 - cos(s.end) * s.e2) * uToLocal[i];
  s.from = at + h * b * off - s.dir * near;
  float corner = h * b * tan(0.5 * min(acos(clamp(dot(dir, s.dir), -1.0, 1.0)), 2.4));
  s.inTo = from + dir * max(near + corner, 0.0);
  s.outOf = s.from + s.dir * max(near - corner, 0.0);
  return s;
}

float spreadBy(Pass s) { return s.px * (2.0 / (s.path.b * s.path.b) + 1.0 / max(abs(s.path.b - SHADOW), 0.02) * exp(-abs(s.path.b - SHADOW))); }

float gHit;   // how far away something hides what is behind it, 0 for nothing

void drawPass(int i, Pass s, vec2 foot, inout vec3 light, inout float through) {
  uIn = uInks[3 * i];
  uMid = uInks[3 * i + 1];
  uOut = uInks[3 * i + 2];
  gE1 = s.e1;
  gE2 = s.e2;
#ifdef GAS
  crossDisc(s.path, s.first, s.tilt, s.end, min(foot.x, 3.0), uEffort.y, light, through);
  if (gHit == 0.0 && through < 0.5)
    gHit = length(uHoles[i].xyz + uHoles[i].w * (placeAt(s.path, s.first) * uToLocal[i]) - uEye);
  crossDisc(s.path, s.first + PI, s.tilt, s.end, min(foot.y, 3.0), uEffort.y / 2, light, through);
#endif
  float width = max(0.012, 0.8 * s.px);
  float off = (s.path.b - SHADOW - 0.4 * width) / width;
  light += s.ahead * through * uRing[i] * ringBand(s.first) * exp(-off * off) * min(1.0, 0.02 / width);
  if (gHit == 0.0 && isLost(s.path)) gHit = length(uHoles[i].xyz - uEye);
  through *= mix(1.0, smoothstep(-0.7, 0.7, (s.path.b - SHADOW) / s.px), s.ahead);
}

// The gas round both, which their turning keeps clear of the middle, and two arms that fall from it to the holes.
// It is a thin sheet, met by the straight line from one point to another.
// `spread` is how much farther apart neighbouring rays go, rad a pixel, since a hole bent them.
void wideGas(vec3 from, vec3 to, float spread, inout vec3 light, inout float through) {
#ifdef GAS
  vec3 a = uToOrbit * from, b = uToOrbit * to;
  if (a.z * b.z >= 0.0 || through < 0.004) return;
  vec3 q = mix(a, b, a.z / (a.z - b.z));
  float r = length(q.xy) / uApart;
  if (r > RING_OUT + 0.6 || r < 0.2) return;
  vec3 dir = normalize(b - a);
  float slant = 1.0 / max(abs(dir.z), 0.06);
  float foot = (length(q - uToOrbit * uEye) * uPixel / uApart + r * spread) * slant;
  float angle = atan(q.y, q.x);
  bool onRing = r > RING_LEAST;
  vec2 c = vec2(0.0);
  if (onRing) c = pattern(r * uWide, uTurn * angle / 6.2831853 + uOrbitTurn, foot * uWide);

  // The two holes stir its inner edge, which goes round with them.
  float wall = RING_IN + 0.14 * cos(2.0 * angle - 1.1) - 0.5 * c.y;
  float ring = !onRing ? 0.0 : smoothstep(wall, wall + 0.3, r + 0.2 * c.x) * smoothstep(RING_OUT, 2.0, r + 0.7 * c.y + 0.4 * c.x);
  float arms = 0.0;
  vec2 along2 = vec2(0.0);
  for (int i = 0; i < 2; i++) {
    // From the ring to where each hole is, winding ahead of it.
    float own = i == 0 ? uBalance : 1.0 - uBalance;
    float f = clamp((r - own) / (1.9 - own), 0.0, 1.0);
    float at = (i == 0 ? PI : 0.0) + 0.2 - uTurn * 2.1 * f;
    float off = abs(mod(angle - at + PI, 2.0 * PI) - PI) * r;
    float broad = mix(0.045, 0.2, f);
    // It ends where the disc of the hole begins.
    float disc = length(q - uToOrbit * uHoles[i].xyz) / (uGas.y * uHoles[i].w);
    float arm = exp(-off * off / (broad * broad)) * smoothstep(0.45, 1.0, disc) * smoothstep(own, own + 0.16, r) * smoothstep(2.1, 1.6, r);
    if (arm > 0.004) {
      // Its threads run along it.
      float sideways = sin(angle - at) * r / broad;
      along2 += arm * pattern(7.0 * exp(0.4 * sideways), 0.35 * f + 0.37 * float(i) + 0.012 * uClock, 0.12 + 2.8 * foot / broad);
      arms += arm;
    }
  }
  c = mix(c, along2 / max(arms, 1e-3), clamp(arms * 8.0, 0.0, 1.0));
  float threads = clamp(0.36 + 3.2 * c.x + 1.5 * c.y, 0.0, 2.0);
  float dense = (ring + 0.9 * arms) * threads;
  if (dense < 0.002) return;
  float cover = 1.0 - exp(-dense * 0.55 * min(slant, 3.0));
  float hot = pow(RING_IN / max(r, 0.6), 1.5);
  vec3 hue = mix(uInks[2], uInks[1], clamp(1.5 * hot - 0.75 + 0.5 * arms, 0.0, 1.0));
  float side = 1.0 - 0.2 * uTurn * dot(vec2(-q.y, q.x) / max(length(q.xy), 1e-4), dir.xy);
  vec3 glow = hue * uWideGain * (0.12 + hot) * (0.12 + 1.9 * clamp(0.42 + 3.0 * c.x + 0.8 * c.y, 0.0, 1.9)) * side * side;
  glow = uGrade.x * max(mix(vec3(dot(glow, vec3(0.2126, 0.7152, 0.0722))), glow, uGrade.y), 0.0);
  light += through * cover * glow;
  through *= 1.0 - 0.75 * cover;
  if (gHit == 0.0 && through < 0.5) gHit = length(q - uToOrbit * uEye);
#endif
}

struct Line { vec3 from, dir; };

// Turns a line toward a place, or away from it, about the point that is so far along.
Line tilt(Line line, vec3 toward, float angle, float far) {
  vec3 pivot = line.from + line.dir * far;
  vec3 side = toward - line.from;
  side -= line.dir * dot(side, line.dir);
  vec3 dir = normalize(line.dir + angle * side / max(length(side), 1e-4));
  return Line(pivot - dir * far, dir);
}

Line between2(Line a, Line b, float share) { return Line(mix(a.from, b.from, share), normalize(mix(a.dir, b.dir, share))); }

// The whole bend of light that passes well clear of a hole: `x` is its horizon over how far off the ray points.
float bendOf(float x, float away) {
  x = min(x * sqrt(1.0 - min(1.0 / away, 0.9)), 0.3);
  return 2.0 * x * (1.0 + 1.4726 * x + 2.667 * x * x);
}

void main() {
  vec4 far = uUnproject * vec4(vAt, 1.0, 1.0);
  vec3 ray = normalize(far.xyz / far.w);
  // The one it is nearest to first.
  int i = dot(uHoles[0].xyz - uHoles[1].xyz, ray) <= 0.0 ? 0 : 1;
  int k = 1 - i;
  vec3 atOne = uHoles[i].xyz - uEye, atTwo = uHoles[k].xyz - uEye;
  float nearOne = dot(atOne, ray), nearTwo = dot(atTwo, ray);
  vec3 toOne = atOne - ray * nearOne, toTwo = atTwo - ray * nearTwo;
  float bOne = max(length(toOne), 0.02), bTwo = max(length(toTwo), 0.02);
  // Where the ray is as far along at both, each has done half of its bending before the other's. So each bend is cut in
  // the part before the other hole and the part after it, and the picture has no seam where the order changes. A bend
  // that is much the stronger of the two is left whole.
  float between = nearTwo - max(nearOne, 0.0);
  float allOne = bendOf(uHoles[i].w / bOne, length(atOne) / uHoles[i].w);
  float allTwo = bendOf(uHoles[k].w / bTwo, length(atTwo) / uHoles[k].w);
  float halfOne = nearOne / length(atOne), halfTwo = nearTwo / length(atTwo);
  float weakOne = smoothstep(0.4, 1.0, bOne / bTwo), weakTwo = smoothstep(0.4, 1.0, bTwo / bOne);
  float before = weakTwo * allTwo * max(halfTwo - between / length(vec2(between, bTwo)), 0.0) * 0.5;
  float after = weakOne * allOne * (1.0 - between / length(vec2(between, bOne))) * 0.5;
  float level = exp(-4.0 * between * between / (uApart * uApart * 0.25));

  Line line = Line(uEye, ray);
  Line now = tilt(line, uHoles[k].xyz, before, nearOne);
  Pass one = passBy(i, now.from, now.dir);
  Line out1 = Line(one.from, one.dir);
  now = tilt(tilt(out1, uHoles[k].xyz, -before, nearOne), uHoles[i].xyz, -after, nearTwo);
  // Side by side, the other one's bend so far is as good as none but its own.
  Line beside = tilt(line, uHoles[i].xyz, 0.5 * allOne * (1.0 + halfOne) - after, nearTwo);
  now = between2(now, beside, level * weakOne);
  Pass two = passBy(k, now.from, now.dir);
  now = tilt(Line(two.from, two.dir), uHoles[i].xyz, after, nearTwo);
  beside = tilt(out1, uHoles[k].xyz, 0.5 * allTwo * (1.0 + halfTwo) - before, nearOne);
  now = between2(now, beside, level * (0.5 + 0.5 * (weakTwo - weakOne)));
  vec3 dir = now.dir;
  // The corners of the way through the wide ring, all joined, so that no part of the ring is missed or met twice. Where
  // the ray comes to both holes at once there is only one corner.
  float half1 = max(nearTwo, 0.0);
  vec3 only = 0.5 * (uEye + ray * half1 + now.from + dir * half1);
  vec3 corner1 = mix(0.5 * (one.inTo + one.outOf), only, level), corner2 = mix(0.5 * (two.inTo + two.outOf), only, level);
  // Kept by hole and not by order, so that nothing jumps between neighbouring pixels where the order changes.
  vec2 r0 = i == 0 ? one.r : two.r, r1 = i == 0 ? two.r : one.r;
  vec2 foot0 = 0.5 * fwidth(r0), foot1 = 0.5 * fwidth(r1);

  vec3 light = vec3(0.0);
  float through = 1.0;
  gHit = 0.0;
  wideGas(uEye, corner1, 0.0, light, through);
  drawPass(i, one, i == 0 ? foot0 : foot1, light, through);
  bool goesOn = !isLost(one.path);
  if (goesOn) {
    wideGas(corner1, corner2, spreadBy(one), light, through);
    drawPass(k, two, i == 0 ? foot1 : foot0, light, through);
    goesOn = !isLost(two.path);
  }
  if (goesOn) {
    wideGas(corner2, corner2 + dir * 400.0 * uApart, spreadBy(one) + spreadBy(two), light, through);
    float angle = acos(clamp(dot(ray, uToMiddle), -1.0, 1.0));
    float keep = 1.0 - smoothstep(uReach.x, uReach.y, angle);
    if (through > 0.002) light += through * skyFrom(normalize(mix(ray, dir, keep)), ray);
  }
  outColor = vec4(light, 1.0);
  vec4 at = uToClip * vec4(cameraPosition + ray * gHit * uRadius, 1.0);
  gl_FragDepth = gHit > 0.0 && at.w > 0.0 ? clamp(0.5 + 0.5 * at.z / at.w, 0.0, 1.0) : 1.0;
}
