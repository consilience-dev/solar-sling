// The clouds of a planet that a story goes down to, with relief: the light is asked for toward the sun over tens of
// kilometres, so a tower throws its shadow over the deck behind it, from any height. The ray goes on to where the next
// cloud can be and takes small steps only inside. Lengths in kilometres.
precision highp float;
precision highp sampler3D;
#include <relativity>
#include <voyage-air>
#include <voyage-depth>
uniform samplerCube uWeatherBox;
uniform sampler3D uCloudNoise;
uniform vec3 uEyeUp;        // straight up at the eye
uniform vec2 uShell;        // the lowest and the highest cloud over the radius
uniform float uEyeHigh;     // the eye over the radius
uniform vec3 uCloudAt;      // the eye, by the period of the noise
uniform float uTile;        // the widest noise repeats after so many km
uniform vec3 uZone;
uniform float uPixel;
uniform float uMetres;
uniform vec4 uDepth;
uniform float uStarK;
const float THIN = 0.55;         // light that the thin sheet takes at most, and its height
const float THIN_HIGH = 12.5;
const float CLOSE = 60.0;
in vec3 vRay;
#ifdef HALF
uniform mat3 uEyeAxes;
uniform vec2 uHalf;
uniform vec2 uSmooth;        // points of the smooth clouds
uniform ivec2 uTurn;         // the one of each two by two that is looked at in this picture
uniform float uRound;        // how often all four had their turn
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outAway;
#else
out vec4 outColor;
#endif

#include <cloud-tall>
// Where a line from a height `h` meets the ball at the height `a`: near and far. `c` and `s` are its cosine to straight
// up and the square of its sine.
vec2 meet(float h, float c, float s, float a) {
  float r = uAirSize.x + h;
  float b = uAirSize.x + a;
  float d = (b - r) * (b + r) + r * r * c * c;
  if (h > a + 50.0) d = b * b - r * r * s;
  if (d < 0.0) return vec2(1.0, -1.0);
  float m = r * c;
  float root = sqrt(d);
  float q = m > 0.0 ? -(m + root) : root - m;
  float k = (r - b) * (r + b);
  float other = abs(q) > 1e-6 ? k / q : 0.0;
  return vec2(min(q, other), max(q, other));
}
// The sun on a cloud. What the air takes out of the beam comes down on the cloud as light of the sky, so by day it is white.
// Near the night it turns to a soft rose.
vec3 beamAt(vec3 up, float r, float sunUp) {
  vec3 beam = airSun(up * r);
  float lum = dot(beam, vec3(0.3, 0.55, 0.15));
  vec3 white = (lum + (1.0 - lum) * 0.45) * vec3(1.0, 1.015, 1.05);
  vec3 dusk = mix(beam, lum * vec3(1.12, 0.98, 0.92), 0.8) * smoothstep(-0.09, 0.05, sunUp);
  return mix(dusk, white, 0.9 * smoothstep(-0.05, 0.11, sunUp)) * uAirLight;
}
vec3 glowAt(float sunUp) { return vec3(0.035, 0.055, 0.1) * uAirLight * smoothstep(-0.25, 0.3, sunUp); }
float forward(float c, float g) {
  float k = 1.0 + g * g - 2.0 * g * c;
  return (1.0 - g * g) / (k * sqrt(k));
}

// The thin ice clouds are one sheet over all others: their light before the air, and how much they cover.
vec4 thinAt(vec3 dir, float t) {
  vec3 p = uAirEye + dir * t;
  vec3 up = normalize(p);
  float foot = t * uPixel / max(abs(dot(up, dir)), 0.06);
  vec3 at = uCloudAt + dir * t;
  vec3 off = (puffs(at, uTile * 6.0, foot).xzw - vec3(0.5, 0.5, 0.4)) * 60.0 / uAirSize.x;
  float much = textureLod(uWeatherBox, uTallAxis * (up + off), log2(max(1.0, foot / MAP_KM))).w;
  if (much < 0.01) return vec4(0.0);
  // Drawn out along the wind, and the wind bends.
  vec3 bend = puffs(at, uTile * 9.0, foot).xzw - 0.5;
  vec3 q = (at + bend * 70.0) * vec3(1.0, 4.5, 1.0);
  vec3 s = (at + bend * 12.0) * vec3(1.0, 3.2, 1.0);
  float a = puffs(q, uTile * 7.0, foot * 4.5).z;
  float b = puffs(q, uTile * 1.9, foot * 4.5).z;
  float c = puffs(s, uTile * 0.6, foot * 3.2).z;
  float e = puffs(s, uTile * 0.15, foot * 3.2).z;
  float threads = smoothstep(0.42, 0.95, a * 0.5 + b * 0.3 + 0.24 * much) * smoothstep(-0.1, 0.9, a * 0.4 + c * 0.75 + e * 0.35 - 0.3);
  float cover = 1.0 - exp(-THIN * much * threads / max(abs(dot(up, dir)), 0.22));
  float sunUp = dot(up, uAirSun);
  vec3 lit = beamAt(up, length(p), sunUp) * (0.16 * forward(dot(dir, uAirSun), 0.75) + 0.42) + glowAt(sunUp) * 0.6;
  return vec4(lit * cover, cover);
}

void main() {
#ifdef HALF
  vec2 point = vec2(ivec2(gl_FragCoord.xy) * 2 + uTurn) + 0.5;
  vec3 ray = uEyeAxes * vec3((point / uSmooth * 2.0 - 1.0) * uHalf, -1.0);
  // Each point begins its steps elsewhere, and elsewhere again when its turn comes back.
  float jitter = fract(fract(52.9829189 * fract(dot(point, vec2(0.06711056, 0.00583715)))) + uRound * 0.618034);
#else
  vec3 ray = vRay;
  float jitter = 0.5;
#endif
  vec3 dir = relUnaberrate(normalize(ray));
  float h = uEyeHigh;
  float r = uAirSize.x + h;
  float c = dot(uEyeUp, dir);
  float start = 0.0;
  vec3 here = uEyeUp * r;
  bool isIn = true;
  // The thin sheet first.
  vec3 across = cross(uEyeUp, dir);
  float s = dot(across, across);
  bool isOver = h > THIN_HIGH;
  vec4 thin = vec4(0.0);
  float thinAway = 0.0;
  {
    vec2 m = meet(h, c, s, THIN_HIGH);
    float t = isOver ? m.x : m.y;
    // The planet itself stands before the far side of it.
    vec2 land = meet(h, c, s, min(h - 0.001, 0.0));
    if (m.x <= m.y && t > 0.0 && (isOver || c > 0.0 || land.x > land.y)) {
      thin = thinAt(dir, t);
      thinAway = t;
    }
  }
  if (h > uShell.y) {
    vec2 in0 = meet(h, c, s, uShell.y);
    if (c >= 0.0 || in0.x > in0.y) isIn = false;
    else {
      // From there on everything is counted anew, or a planet far away would have rough edges.
      start = in0.x;
      here += dir * start;
      h = uShell.y;
      r = uAirSize.x + h;
      c = min(-1e-5, dot(normalize(here), dir));
    }
  }
  s = 1.0 - c * c;
  float from = 0.0;
  float to = 0.0;
  if (isIn) {
    vec2 top = meet(h, c, s, uShell.y);
    vec2 base = meet(h, c, s, uShell.x);
    to = top.y;
    if (h < uShell.x) {
      vec2 land = meet(h, c, s, min(h - 0.001, 0.0));
      from = base.y;
      if (c < 0.0 && land.x <= land.y) to = from;
    } else if (c < 0.0 && base.x <= base.y && base.x >= 0.0) to = min(to, base.x);
  }

  vec3 left = vec3(1.0);
  vec3 sum = vec3(0.0);
  float away = 0.0;
  float weigh = 0.0;
  float toSun = dot(dir, uAirSun);
  // Light goes round in a cloud. Each time it does it is less, and knows less of where it came from.
  float phase0 = mix(forward(toSun, 0.72), forward(toSun, -0.22), 0.45);
  float phase1 = mix(forward(toSun, 0.36), 1.0, 0.45);
  float t = from;
  float fit = 0.5;
  vec3 light = vec3(0.0);
  float lightAt = -1e9;
  for (int i = 0; i < STEPS && t < to; i++) {
    float gone = start + t;
    // As small as can be seen from here, and no smaller.
    float small = clamp(min(gone * FINEST, fit), 0.05, 2.5);
    float now = t + small * jitter;
    float bend = sqrt(max(0.0, r * r + 2.0 * r * c * now + now * now));
    float high = h + (2.0 * r * c * now + now * now) / (bend + r);
    vec3 up = (here + dir * now) / (uAirSize.x + high);
    vec3 at = uCloudAt + dir * (start + now);
    float foot = max(gone * uPixel, small * 0.35);
    vec3 warp = tallWarp(at, foot);
    vec4 stand = tallPlace(up + warp, at, foot);
    float low = stand.z;
    float tall = stand.y;
    float slope = abs(dot(up, dir));
    // A low cloud seen from above must not fall between two steps.
    fit = clamp(tall * 0.22, 0.25, 1.4) / max(slope, 0.12);
    float over = max(high - low - tall, low - high);
    if (over > 0.0 || stand.x <= 0.01) {
      // To the height where these clouds are, but never past the next weather.
      float go = stand.x <= 0.01 ? 4.0 : over * 0.8 / max(slope, 0.02);
      // Each jump is of another length, or all rays would come in at the same few depths and draw rings on the cloud.
      t += clamp(go * (0.55 + 0.45 * fract(jitter + float(i) * 0.618 + 0.37)), small, max(4.0, gone * 0.03));
      continue;
    }
    t += small;
    float known = smoothstep(0.11, 0.025, foot / uTile);
    float x = (high - low) / tall;
    float d = tallAt(at, x, stand, known, foot, true);
    if (d <= 0.0) continue;
    float sunUp = dot(up, uAirSun);
    // How much cloud stands between here and the sun, in wider and wider steps. From far away they begin wider, and close
    // by the small heads shade each other.
    bool isClose = gone < CLOSE;
    float depth = 0.0;
    float done = 0.0;
    for (int k = 0; k < 4; k++) {
      float near = k == 0 ? (isClose ? 0.16 : 0.45) : k == 1 ? (isClose ? 0.9 : 1.6) : k == 2 ? 5.0 : 14.0;
      float wide = k == 0 ? 1.3 : k == 1 ? 4.0 : k == 2 ? 10.0 : 24.0;
      float go = mix(wide, near, known);
      float mid = done + go * (0.2 + 0.6 * fract(jitter + float(i) * 0.618 + float(k) * 0.37));
      done += go;
      vec3 q = here + dir * now + uAirSun * mid;
      float ql = length(q);
      float qh = ql - uAirSize.x;
      if (qh > uShell.y) break;
      float qf = max(foot, go * 0.35);
      vec4 there = go > 1.0 ? tallPlace(q / ql + warp, at + uAirSun * mid, qf) : stand;
      float qx = (qh - there.z) / there.y;
      if (qx < 1.0 && there.x > 0.01)
        depth += tallAt(at + uAirSun * mid, max(qx, 0.0), there, known * smoothstep(5.0, 2.0, go), qf, isClose && k == 0) * go;
    }
    // Far away light also comes in between heads too small to see.
    depth *= TALL_THICK * mix(0.34, 0.75, known);
    // Whitest where it is thick, for the light comes back out of it.
    float once = exp(-depth);
    float twice = exp(-0.28 * depth);
    float often = exp(-0.07 * depth);
    if (t - lightAt > 15.0) {
      light = beamAt(up, uAirSize.x + high, sunUp);
      lightAt = t;
    }
    vec3 lit = light * (0.24 * phase0 * once + 0.42 * phase1 * twice + 0.1 * often);
    // At the dark edge of a cloud there is little to send light on.
    lit *= 1.0 - 0.5 * exp(-7.0 * d) * known;
    vec3 sky = (glowAt(sunUp) + light * 0.035) * (0.25 + 0.75 * min(x, 1.0));
    // Far away d is a share of the sky, and thin places fade.
    float kept = exp(-d * TALL_THICK * small * mix(0.7 * d, 1.0, known));
    vec3 part = left * (1.0 - kept);
    sum += part * (lit + sky) * uZone;
    away += part.g * now;
    weigh += part.g;
    left *= kept;
    if (left.g < 0.01) {
      left = vec3(0.0);
      break;
    }
  }
  float alpha = 1.0 - left.g;
  if (alpha + thin.w < 0.003) discard;
  float mean = start + away / max(weigh, 1e-6);
  vec2 way = airReach(dir);
  vec3 airLeft;
  if (alpha > 0.0) {
    vec3 air = airAlong(dir, way.x, min(way.y, mean), 6, airLeft);
    sum = sum * airLeft + air * alpha;
  }
  if (thin.w > 0.001) {
    vec3 air = airAlong(dir, way.x, min(way.y, thinAway), 4, airLeft);
    vec3 ice = thin.rgb * airLeft + air * thin.w;
    sum = isOver ? ice + sum * (1.0 - thin.w) : sum + ice * left.g;
    if (alpha < 0.01) mean = thinAway;
    alpha = 1.0 - (1.0 - alpha) * (1.0 - thin.w);
  }
  if (uRelBeta > 0.0) sum = relSurface(sum, uStarK, relDoppler(dir));
  // From far away the steps of depth are wider than the room between a cloud and its ground.
  mean *= 1.0 - 0.02 * smoothstep(60.0, 400.0, mean);
  outColor = vec4(sum, alpha);
#ifdef HALF
  outAway = vec4(log2(max(mean, 1e-3) * 1000.0 / uMetres / length(ray)), 0.0, 0.0, 1.0);
#else
  gl_FragDepth = clamp(0.5 + 0.5 * groundDepth(mean * 1000.0 / uMetres / length(ray), uDepth), 0.0, 1.0);
#endif
}
