// Ground of a planet, from a picture of the whole ball to the stones beside the ship.
precision highp float;
precision highp int;
#include <relativity>
#include <voyage-air>
uniform vec2 uGrain;      // how rough the finest ground is, and how much its colour differs
uniform float uPixel;     // angle of a pixel
uniform vec4 uShip;       // the ship over this ground: where, in the pattern's metres, and the size of its shadow
uniform vec3 uShipDown;   // straight up at the ship
uniform float uStarK;
uniform float uTime;
centroid in vec3 vNormal;
centroid in vec3 vTone;
centroid in vec3 vPattern;
centroid in vec3 vToEye;
centroid in vec3 vSun;
centroid in vec3 vSky;
centroid in vec3 vAirLight;
centroid in vec3 vAirLeft;
centroid in vec3 vUp;
centroid in float vFar;
#ifdef FOREST
centroid in float vCover;
uniform vec2 uTreesEnd;   // m from the eye: where single trees begin to give way to a roof of leaves, and the last one
uniform vec3 uLitter;     // the floor of the woods
#endif
#ifdef SEA
centroid in float vWater;
#endif
#ifdef SHADE
uniform sampler2D uWeather;   // see voyage/clouds.ts
uniform mediump sampler3D uCloudNoise;
uniform vec3 uCloudAt;
uniform float uTile;
uniform float uCloudHigh;
#endif
centroid in float vCell;
centroid in float vHeight;
uniform vec3 uWall;       // slopes where bare rock begins and is all there is, and how clearly its beds stand out
#ifdef RELIEF
centroid in vec2 vTurn;
uniform vec2 uReliefAt[RELIEF];
uniform vec2 uReliefScale[RELIEF];
uniform vec4 uReliefSize[RELIEF];
uniform float uReliefStep[RELIEF];
uniform sampler2D uRelief0;
#if RELIEF > 1
uniform sampler2D uRelief1;
#endif
#if RELIEF > 2
uniform sampler2D uRelief2;
#endif

// What a map knows at a place and the points of the piece do not show: the slope at the size of a pixel, less the slope
// at the size of the points. The third number is how much of this place the map has.
vec3 relief(sampler2D map, int i, float foot) {
  vec4 size = uReliefSize[i];
  vec2 at = uReliefAt[i] + vTurn * uReliefScale[i];
  vec2 inside = min(at, 1.0 - at) * size.xy;
  float share = i == 0 ? 1.0 : smoothstep(0.0, size.z, min(inside.x, inside.y) - 2.0);
  if (share <= 0.0) return vec3(0.0);
  float fine = max(0.0, log2(foot / uReliefStep[i]));
  float wide = max(0.0, log2(vCell * RELIEF_BLUR / uReliefStep[i]));
  if (fine >= wide) return vec3(0.0, 0.0, share);
  vec2 d = textureLod(map, at, fine).rg - textureLod(map, at, wide).rg;
  return vec3(d * 2.0 * size.w, share);
}
#endif
out vec4 outColor;

float cell(ivec3 p, int period) {
  uvec3 q = uvec3((p % period + period) % period) * uvec3(1597334673u, 3812015801u, 2798796415u);
  uint n = (q.x ^ q.y ^ q.z) * 1597334673u;
  n ^= n >> 15u;
  n *= 2246822519u;
  return float((n ^ (n >> 13u)) & 0xffffffu) * (1.0 / 16777215.0);
}

vec3 lean(ivec3 p, int period) {
  uint n = uint(cell(p, period) * 16777215.0);
  return vec3(n & 255u, (n >> 8u) & 255u, (n >> 16u) & 255u) / 127.5 - 1.0;
}

// Smooth noise about 0, and its slope.
vec4 grain(vec3 p, int period) {
  ivec3 i = ivec3(floor(p));
  vec3 f = p - vec3(i);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec3 d = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  vec4 sum = vec4(0.0);
  for (int c = 0; c < 8; c++) {
    ivec3 o = ivec3(c & 1, (c >> 1) & 1, c >> 2);
    vec3 at = vec3(o);
    vec3 g = lean(i + o, period);
    float n = dot(g, f - at);
    vec3 w = mix(1.0 - u, u, at);
    vec3 s = mix(-d, d, at);
    sum += vec4(n * w.x * w.y * w.z, g * (w.x * w.y * w.z) + n * vec3(s.x * w.y * w.z, w.x * s.y * w.z, w.x * w.y * s.z));
  }
  return sum;
}

// Loose stones: balls that stick out of the ground, few and of every size up to a third of the cell. The first number
// is how high the place lies on one, 0 to 1, then the slope of its side, and -1 to 0 for the shade right beside it.
vec4 stones(vec3 p, int period, float often) {
  ivec3 i = ivec3(floor(p - 0.5));
  vec4 best = vec4(0.0);
  float beside = 0.0;
  for (int c = 0; c < 8; c++) {
    ivec3 o = i + ivec3(c & 1, (c >> 1) & 1, c >> 2);
    float h = cell(o, period);
    if (h > often) continue;
    vec3 r = lean(o + 7, period) * 0.5 + 0.5;
    float wide = 0.1 + 0.24 * r.x * r.x;
    vec3 off = (p - vec3(o) - 0.25 - 0.5 * r.yzx) * (0.75 + 0.5 * r);
    float d = length(off) / wide;
    if (d < 1.0) {
      float high = sqrt(1.0 - d * d);
      if (high > best.x) best = vec4(high, off / wide / max(high, 0.35));
    } else beside = max(beside, (1.0 - smoothstep(1.0, 2.1, d)) * smoothstep(0.1, 0.7, -dot(off, uAirSun) / (d * wide)));
  }
  if (best.x == 0.0) best.x = -beside;
  return best;
}

#ifdef FOREST
#define WAVE (6.28318531 / 512.0)
// The roof of a wood from above: crowns beside each other, with dark gaps. How high the place lies on one, 0 to 1, or
// -1 between them, and the slope of its side.
vec4 crowns(vec3 p, int period, float cover) {
  ivec3 i = ivec3(floor(p - 0.5));
  vec4 best = vec4(-1.0, 0.0, 0.0, 0.0);
  for (int c = 0; c < 8; c++) {
    ivec3 o = i + ivec3(c & 1, (c >> 1) & 1, c >> 2);
    if (cell(o + 31, period) > cover) continue;
    vec3 r = lean(o + 19, period) * 0.5 + 0.5;
    vec3 off = p - vec3(o) - 0.3 - 0.4 * r;
    float wide = 0.45 + 0.25 * r.z;
    float d = length(off) / wide;
    if (d >= 1.0) continue;
    float high = sqrt(1.0 - d * d);
    if (high > best.x) best = vec4(high, off / wide / max(high, 0.3));
  }
  return best;
}
#endif

#ifdef SHADE
// The share of the star's light that no cloud takes on its way to this place. The same clouds as in clouds.frag.glsl.
float open() {
  vec3 up = normalize(vUp);
  float rise = max(dot(up, uAirSun), 0.07);
  float high = uCloudHigh + LIFT * textureLod(uWeather, vec2(0.5 + atan(up.x, up.z) / 6.28318531, 0.5 + asin(clamp(up.y, -1.0, 1.0)) / 3.14159265), 2.0).z;
  float way = max(high - vHeight * 0.001, 0.0) / rise;
  vec3 above = normalize(up * uAirSize.x + uAirSun * way);
  vec2 at = vec2(0.5 + atan(above.x, above.z) / 6.28318531, 0.5 + asin(clamp(above.y, -1.0, 1.0)) / 3.14159265);
  float cover = textureLod(uWeather, at, max(0.0, log2(vFar * uPixel * 0.0001))).x;
  vec3 place = uCloudAt - vToEye * vFar * 0.001 + uAirSun * way;
  float known = smoothstep(0.5, 0.12, vFar * uPixel * 0.001 / uTile);
  float field = texture(uCloudNoise, place / (uTile * 8.0)).z;
  float n = 0.5 + (texture(uCloudNoise, place / uTile).x - 0.5) * mix(0.35, 1.25, smoothstep(0.36, 0.62, field)) + 0.55 * (field - 0.5);
  float d = clamp((n - mix(1.0, 0.16, cover)) / 0.3, 0.0, 1.0);
  return 1.0 - 0.82 * smoothstep(0.1, 0.75, mix(cover, d, known));
}
#endif

void main() {
  vec3 n = normalize(vNormal);
  // Ground seen at a flat angle is squeezed, and its finest sizes would only flicker.
  float foot = vFar * uPixel / pow(max(dot(n, vToEye), 0.05), 0.3);
  float known = 0.0;
#ifdef RELIEF
  vec3 more = relief(uRelief0, 0, foot);
  known = uReliefStep[0];
#if RELIEF > 1
  vec3 next = relief(uRelief1, 1, foot);
  more.xy = mix(more.xy, next.xy, next.z);
  known = mix(known, uReliefStep[1], next.z);
#endif
#if RELIEF > 2
  next = relief(uRelief2, 2, foot);
  more.xy = mix(more.xy, next.xy, next.z);
  known = mix(known, uReliefStep[2], next.z);
#endif
  vec3 up = normalize(vUp);
  float before = dot(n, up);
  vec3 east = normalize(vec3(up.z, 0.0, -up.x));
  // The triangles lean one way already, so what is added is measured along them.
  n = normalize(n - (east * more.x + cross(up, east) * more.y) * max(before, 0.3));
#endif
  vec3 slope = vec3(0.0);
  float shade = 0.0;
  float dark = 1.0;
  float bare = 0.0;
  // Each size of roughness comes in while it is still smaller than two pixels, so nothing is seen to switch on.
  float wide = 64.0;
  int period = PATTERN / 64;
  // Between the points of a coarse piece and the finest patterns there are hills that nobody measured.
  float first = min(1024.0, exp2(floor(log2(max(vCell * 3.0, 1.0)))));
  for (float w = first; w > 64.0; w *= 0.5) {
    float show = smoothstep(1.2, 3.5, w / foot) * smoothstep(1.0, 0.4, w / (vCell * 3.0));
    if (known > 0.0) show *= 1.0 - smoothstep(2.0, 6.0, w / known);
    if (show <= 0.0) continue;
    vec4 g = grain(vPattern / w, PATTERN / int(w));
    slope += g.yzw * show * 0.2;
    shade += g.x * show * 0.2;
  }
  for (int i = 0; i < 9; i++) {
    float show = smoothstep(1.2, 3.5, wide / foot);
    if (show <= 0.0) break;
    vec4 g = grain(vPattern / wide, period);
    slope += g.yzw * show * 0.5;
    shade += g.x * show * 0.5;
    wide *= 0.5;
    period *= 2;
  }
  slope *= uGrain.x;
  float gap = 0.0;
#ifdef FOREST
  // Far away the wood is a roof of leaves. Near by it is trees, and this is the floor between them.
  float roof = vCover * smoothstep(uTreesEnd.x, uTreesEnd.y, vFar);
  float under = vCover - roof;
  if (roof > 0.0) {
    for (int k = 0; k < 2; k++) {
      float size = k == 0 ? 11.0 : 44.0;
      float show = roof * smoothstep(0.8, 3.0, size / foot) * (k == 0 ? 1.0 : 0.45);
      if (show <= 0.0) continue;
      vec3 p = vPattern / (k == 0 ? 8.0 : 32.0);
      // Pushed about a little, or a flat cut through the crowns shows them in rows. Both waves fit the period.
      p += 0.55 * sin(p.yzx * (138.0 * WAVE) + 2.1 * sin(p.zxy * (73.0 * WAVE)));
      vec4 g = crowns(p, PATTERN / (k == 0 ? 8 : 32), min(1.0, vCover * 1.2));
      slope += g.yzw * show * 0.5 / max(uGrain.x, 0.1);
      // Seen from the side, one crown hides the gap behind it.
      float seen = 0.25 + 0.75 * smoothstep(0.1, 0.8, dot(n, vToEye));
      gap = max(gap, show * seen * (g.x < 0.0 ? 1.0 : 0.45 * (1.0 - g.x)));
    }
    shade *= 1.0 - 0.6 * roof;
  }
#endif
  // Below a few metres there are stones on the sand.
  wide = 8.0;
  period = PATTERN / 8;
  for (int i = 0; i < 5; i++) {
    float show = smoothstep(1.0, 3.5, wide * 0.3 / foot);
    if (show <= 0.0) break;
    vec4 g = stones(vPattern / wide, period, (i == 0 ? 0.1 : 0.34) * clamp(1.0 + 2.5 * shade, 0.2, 1.6));
    float on = smoothstep(0.0, 0.3, g.x);
    slope = mix(slope, slope * 0.4 - g.yzw * 0.9, on * show);
    dark = min(dark, 1.0 + show * 0.6 * min(g.x, 0.0));
    bare = max(bare, on * show);
    wide *= 0.5;
    period *= 2;
  }
  slope -= n * dot(slope, n);
  vec3 bent = normalize(n - slope);
  vec3 ground = vTone;
#ifdef FOREST
  ground = mix(ground, uLitter, under);
  // The colour of the roof has its gaps in it, so what is lit is a little brighter.
  ground *= 1.0 + 0.5 * roof - 1.25 * gap;
  dark *= 1.0 - 0.72 * under;
#endif
  vec3 tone = ground * clamp(1.0 + shade * uGrain.y, 0.35, 1.8);
  // Steep ground sheds its dust. The beds of rock in it lie level, and are one all along a canyon.
  float rise = dot(normalize(n - slope * 0.35), normalize(vUp));
  float steep = sqrt(max(0.0, 1.0 - rise * rise)) / max(rise, 0.2);
  float wall = smoothstep(uWall.x, uWall.y, steep);
  float beds = 0.0;
  float thick = 640.0;
  float weight = 0.5;
  for (int i = 0; i < 5; i++) {
    float show = smoothstep(1.0, 3.0, thick / (foot * max(steep, 0.25)));
    if (show <= 0.0 || wall <= 0.0) break;
    float at = vHeight / thick + 0.09 * shade + 7.3 * float(i);
    float k = floor(at);
    float f = at - k;
    f = smoothstep(0.32, 0.68, f);
    beds += weight * show * (mix(cell(ivec3(int(k), i, 5), PATTERN), cell(ivec3(int(k) + 1, i, 5), PATTERN), f) - 0.5);
    thick *= 0.38;
    weight *= 0.85;
  }
#ifdef FOREST
  wall *= 1.0 - vCover;
#endif
  tone *= mix(vec3(1.12, 1.1, 1.06), vec3(0.62, 0.64, 0.7) * exp(beds * uWall.z), wall);
  tone = mix(tone, vec3(dot(tone, vec3(0.4))) * vec3(0.95, 0.8, 0.72), 0.7 * bare);

  float straight = dot(n, uAirSun);
  float lit = max(dot(bent, uAirSun), 0.0) * smoothstep(-0.05, 0.06, straight);
  // Loose ground is as bright at its edge as in its middle, and brightest with the sun behind the eye.
  float eye = max(dot(bent, vToEye), 0.0);
  lit *= mix(1.0, 1.55 / (0.55 + lit + eye), 0.45);
  lit *= 1.0 + 0.22 * pow(max(dot(vToEye, uAirSun), 0.0), 24.0);

  vec3 off = vPattern - uShip.xyz;
  off -= PERIOD * round(off / PERIOD);
  float below = dot(off, uShipDown);
  // The ship's shadow falls along the light, and the sky's light is missing right below it.
  float along = -below / max(0.12, dot(uAirSun, uShipDown));
  float beside = length(off + uAirSun * along);
  float hidden = uShip.w > 0.0 ? 1.0 - smoothstep(uShip.w * 0.82, uShip.w * 1.12 + 0.012 * along, beside) : 0.0;
  hidden *= step(0.0, along) * smoothstep(-0.1, 0.05, dot(uAirSun, uShipDown));
  float near = uShip.w > 0.0 ? exp(-dot(off, off) / (uShip.w * uShip.w * 1.4)) : 0.0;

  vec3 sun = vSun;
#ifdef SHADE
  sun *= open();
#endif
  vec3 color = tone * (sun * lit * dark * (1.0 - hidden) + vSky * (0.55 + 0.45 * dot(bent, vUp)) * (1.0 - 0.7 * near));
#ifdef SEA
  float wet = smoothstep(0.42, 0.58, vWater);
  if (wet > 0.0) {
    vec3 level = normalize(vUp);
    vec3 wave = vec3(0.0);
    float size = 256.0;
    int often = PATTERN / 256;
    float hides = 0.012;
    for (int i = 0; i < 9; i++) {
      float show = smoothstep(1.5, 5.0, size / foot);
      float steep = i < 2 ? 0.03 : 0.07;
      // Two trains of waves cross each other, and shorter ones run slower.
      float run = uTime * sqrt(size) * 0.9 / size;
      if (show > 0.0) wave += (grain(vPattern / size + vec3(run, 0.3 * run, -0.6 * run), often).yzw + grain(vPattern.zxy / size + vec3(-0.4 * run, run, 0.5 * run) + 3.0, often).zwy) * steep * show;
      hides += steep * steep * (1.0 - show) * 0.35;
      size *= 0.5;
      often *= 2;
    }
    wave -= level * dot(wave, level);
    vec3 face = normalize(level - wave);
    float rise = max(dot(level, vToEye), 0.02);
    float flat0 = max(dot(face, vToEye), 0.02);
    // Waves too small to see lean toward the eye, so a far sea is never a perfect mirror.
    float back = 0.02 + 0.98 * pow(1.0 - clamp(flat0 + 0.9 * sqrt(hides) * (1.0 - rise), 0.0, 1.0), 5.0);
    vec3 mid = normalize(vToEye + uAirSun);
    float c = max(dot(mid, face), 0.001);
    float c2 = c * c;
    // Beckmann: how many of the little faces throw the star at the eye.
    float glint = exp((c2 - 1.0) / (c2 * 2.0 * hides)) / (2.0 * hides * c2 * c2) * 0.08;
    glint *= 0.02 + 0.98 * pow(1.0 - max(dot(mid, vToEye), 0.0), 5.0);
    vec3 mirror = vSky * mix(vec3(1.25, 1.12, 1.0), vec3(0.62, 0.74, 0.95), clamp(2.0 * rise, 0.0, 1.0)) * 0.95;
    vec3 body = vTone * (sun * max(dot(level, uAirSun), 0.0) * (1.0 - hidden) + vSky);
    vec3 sea = body * (1.0 - back) + mirror * back + sun * min(glint, 40.0) * (1.0 - hidden);
    // A line of foam where it meets the land, near enough to see one.
    float foam = smoothstep(0.62, 0.5, vWater) * smoothstep(-0.1, 0.35, shade) * smoothstep(3.0, 0.5, foot);
    sea = mix(sea, vec3(0.7) * (sun * 0.6 + vSky), 0.6 * foam);
    color = mix(color, sea, wet);
  }
#endif
  color = color * vAirLeft + vAirLight;
  if (uRelBeta > 0.0) color = relSurface(color, uStarK, relDoppler(-vToEye));
  outColor = vec4(color, 1.0);
}
