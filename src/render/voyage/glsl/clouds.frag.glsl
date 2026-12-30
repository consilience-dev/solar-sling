// Clouds with depth, one rule from a ball in the distance to the inside of one. A ray goes through the layers in steps
// and gathers the light that the cloud sends to the eye. Lengths in kilometres.
precision highp float;
precision highp sampler3D;
#include <relativity>
#include <voyage-air>
#include <voyage-depth>
#ifdef RINGS
#include <voyage-rings>
#else
uniform mat3 uToAxis;       // turns a direction so that the planet's axis points along y
#endif
uniform sampler2D uWeather;
uniform sampler3D uCloudNoise;
uniform vec3 uEyeUp;        // straight up at the eye
uniform vec2 uShell;        // the lowest and the highest cloud over the radius
uniform float uEyeHigh;     // the eye over the radius
uniform vec4 uLayers[LAYERS];  // base, top, light lost on each km, cover
uniform vec3 uCloudAt;      // the eye, by the period of the noise
uniform float uTile;        // the widest noise repeats after so many km
uniform vec3 uZone;         // light that the cloud gives back: pale zones, dark belts, the great spot, lower layers
uniform vec3 uBelt;
uniform vec3 uSpot;
uniform vec3 uUnder;
uniform vec4 uGas;          // of deep gas: haze at 1 bar on each km, how fast it grows with depth, where light begins to fail, over which depth
uniform float uPixel;
uniform float uMetres;
uniform vec4 uDepth;
uniform float uStarK;
in vec3 vRay;
#ifdef HALF
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outAway;
#else
out vec4 outColor;
#endif

vec2 mapAt(vec3 up) {
  return vec2(0.5 + atan(up.x, up.z) / 6.28318531, 0.5 + asin(clamp(up.y, -1.0, 1.0)) / 3.14159265);
}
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

// Light that is left in deep gas: the deeper, the redder and the darker.
vec3 gloom(float h) {
#ifdef DEEP
  float d = max(0.0, uGas.z - h) / uGas.w;
  return exp(-d * vec3(0.72, 1.0, 1.55));
#else
  return vec3(1.0);
#endif
}

#ifdef FINE
// The map of the weather has points of 13 km. Its shapes are pulled apart by the noise, so that no square of it shows.
vec3 astray(vec3 up, vec3 at, float foot) {
  float known = smoothstep(24.0, 6.0, foot);
  if (known <= 0.0) return up;
  vec3 n = texture(uCloudNoise, at / (uTile * 6.0)).xzw - vec3(0.5, 0.5, 0.4);
  return normalize(up + n * known * ASTRAY / uAirSize.x);
}
#endif

struct Cloud { float thick; float high; float x; int layer; };

// How thick the cloud is at a place, 0 to 1 times what its layer takes on each km. `step` is the finest that counts.
Cloud cloudAt(vec3 at, float h, vec4 weather, float finest, bool isRough) {
  Cloud c = Cloud(0.0, 0.0, 0.0, 0);
#ifndef DEEP
  h -= weather.z * LIFT;
#endif
  for (int i = 0; i < LAYERS; i++) {
    vec4 layer = uLayers[i];
    if (h < layer.x || h > layer.y) continue;
#ifdef DEEP
    // The lower layers have weather of their own, that only follows the belts a little.
    float cover = i == 0 ? weather.x * (0.55 + 0.6 * layer.w) : clamp(layer.w + 0.5 * (weather.y - 0.5), 0.0, 1.0);
    float tall = i == 0 ? mix(0.45, 1.0, weather.y) : mix(0.3, 1.0, weather.x);
#else
    float cover = weather.x;
    float tall = mix(0.12, 1.0, weather.y * weather.y);
#endif
    if (cover <= 0.01) continue;
    float known = smoothstep(0.5, 0.12, finest / uTile);
    float n = 0.5;
    float fine = 0.55;
    if (known > 0.0) {
      vec4 a = texture(uCloudNoise, at / uTile);
      // Fields of heads, with smooth cloud between them.
      float field = texture(uCloudNoise, at / (uTile * 8.0)).z;
      n = mix(0.5, 0.5 + (a.x - 0.5) * mix(0.35, 1.25, smoothstep(0.36, 0.62, field)) + 0.55 * (field - 0.5), known);
      float more = smoothstep(0.5, 0.12, finest / (uTile * 0.125));
      if (!isRough && more > 0.0) {
        vec4 b = texture(uCloudNoise, at / (uTile * 0.125));
        fine = mix(fine, b.y, more);
        float most = smoothstep(0.5, 0.12, finest / (uTile * 0.015625));
        if (most > 0.0) fine = mix(fine, 0.68 * b.y + 0.32 * texture(uCloudNoise, at / (uTile * 0.015625)).y, most);
      }
    }
    // Where a cloud is thick it also stands high: heads and valleys, not a lid.
    float x = (h - layer.x) / ((layer.y - layer.x) * tall * mix(0.62, clamp(0.1 + 1.3 * (n - 0.12), 0.1, 1.0), known));
    if (x > 1.0) continue;
    // Flat below, round on top.
    float shape = smoothstep(0.0, 0.1, x) * (1.0 - smoothstep(0.45, 1.0, x) * 0.7);
    float gate = mix(1.0, 0.16, cover * shape);
    float d = clamp((n - gate) / 0.3, 0.0, 1.0);
    // From far away only the mean of it is left.
    d = mix(cover * shape, d, known);
    // Edges fray, and more so on top.
    float fray = (1.0 - fine) * mix(0.35, 0.62, x);
    d = clamp((d - fray * (1.0 - d * 0.55)) / max(0.05, 1.0 - fray), 0.0, 1.0);
    if (d <= 0.0) continue;
    c.thick = d * layer.z;
    c.high = x;
    c.x = d;
    c.layer = i;
    return c;
  }
  return c;
}

float forward(float c, float g) {
  float k = 1.0 + g * g - 2.0 * g * c;
  return (1.0 - g * g) / (k * sqrt(k));
}

const float ORDER[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);

void main() {
  vec3 dir = relUnaberrate(normalize(vRay));
  float h = uEyeHigh;
  float r = uAirSize.x + h;
  float c = dot(uEyeUp, dir);
  float start = 0.0;
  vec3 here = uEyeUp * r;
  if (h > uShell.y) {
    vec3 across = cross(uEyeUp, dir);
    vec2 in0 = meet(h, c, dot(across, across), uShell.y);
    if (c >= 0.0 || in0.x > in0.y) discard;
    // From there on everything is counted anew, or a planet far away would have rough edges.
    start = in0.x;
    here += dir * start;
    h = uShell.y;
    r = uAirSize.x + h;
    c = min(-1e-5, dot(normalize(here), dir));
  }
  float s = 1.0 - c * c;
  float from = 0.0;
  float to;
  bool isFloor = false;
  vec2 top = meet(h, c, s, uShell.y);
  vec2 base = meet(h, c, s, uShell.x);
  if (h < uShell.x) {
#ifndef DEEP
    vec2 land = meet(h, c, s, min(h - 0.001, 0.0));
    if (c < 0.0 && land.x <= land.y) discard;
#endif
    from = base.y;
    to = top.y;
  } else {
    to = top.y;
    if (c < 0.0 && base.x <= base.y && base.x >= 0.0) {
      to = min(to, base.x);
      isFloor = true;
    }
  }
  float whole = to - from;
  if (whole <= 0.0) discard;

  ivec2 px = ivec2(gl_FragCoord.xy) & 3;
#ifdef HALF
#ifdef FINE
  px &= 1;
  float jitter = (ORDER[px.x + 4 * px.y] + 0.5) / 13.0;
#else
  float jitter = (ORDER[px.x + 4 * px.y] + 0.5) / 16.0;
#endif
#else
  float jitter = 0.5;
#endif
  // Near the eye the steps are short, from afar they are even.
  float even = clamp((start + from) / (start + from + 0.35 * whole), 0.02, 1.0);
  vec3 left = vec3(1.0);
  vec3 sum = vec3(0.0);
  float away = 0.0;
  float weigh = 0.0;
  float toSun = dot(dir, uAirSun);
  // Light goes round in a cloud. Each time it does it is less, and knows less of where it came from.
  float phase0 = mix(forward(toSun, 0.72), forward(toSun, -0.22), 0.45);
  float phase1 = mix(forward(toSun, 0.36), 1.0, 0.45);
  float last = from;
  for (int i = 0; i < STEPS; i++) {
    float x = (float(i) + 1.0) / float(STEPS);
    float next = from + whole * x * mix(x, 1.0, even);
    float wide = next - last;
    float t = last + wide * jitter;
    last = next;
    float high = h + (2.0 * r * c * t + t * t) / (sqrt(max(0.0, r * r + 2.0 * r * c * t + t * t)) + r);
    vec3 place = here + dir * t;
    vec3 up = normalize(place);
    float foot = max((start + t) * uPixel, wide * 0.35);
    vec3 at = uCloudAt + dir * (start + t);
#ifdef FINE
    vec3 over = astray(up, at, foot);
#else
    vec3 over = up;
#endif
    vec4 weather = textureLod(uWeather, mapAt(uToAxis * over), log2(max(1.0, foot / MAP_KM)));
    Cloud cloud = cloudAt(at, high, weather, foot, false);
    vec3 dim = gloom(high);
    float sunUp = dot(up, uAirSun);
#ifdef DEEP
    float haze = uGas.x * exp(min(7.0, -high / uGas.y));
    vec3 day = uAirLight * dim * smoothstep(-0.12, 0.35, sunUp);
#ifdef RINGS
    day *= mix(0.06, 1.0, ringShade(place));
#endif
#else
    float haze = 0.0;
    vec3 day = uAirLight;
#endif
    float take = cloud.thick + haze;
    if (take <= 1e-5) continue;
    vec3 glow = vec3(0.0);
    if (cloud.thick > 0.0) {
      vec4 layer = uLayers[cloud.layer];
      float tall = layer.y - layer.x;
      float depth = 0.0;
      float done = 0.0;
      for (int k = 0; k < 4; k++) {
        float go = tall * (0.05 + 0.11 * float(k * k));
        float d = done + go * 0.5;
        float over = high + d * sunUp + d * d * (1.0 - sunUp * sunUp) / (2.0 * uAirSize.x);
        depth += cloudAt(at + uAirSun * d, over, weather, max(foot, go * 0.4), k > 1).thick * go;
        done += go;
      }
      // Whitest where it is thick, for the light comes back out of it.
      float once = exp(-depth);
      float twice = exp(-0.28 * depth);
      float often = exp(-0.07 * depth);
      vec3 sun = day * airSun(place);
      vec3 lit = sun * smoothstep(-0.09, 0.03, sunUp) * (0.2 * phase0 * once + 0.3 * phase1 * twice + 0.22 * often);
      // At the dark edge of a cloud there is little to send light on.
      lit *= 1.0 - 0.45 * exp(-9.0 * cloud.x);
      vec3 sky = (airSky(sunUp) + day * 0.12 * smoothstep(-0.1, 0.4, sunUp)) * (0.25 + 0.75 * cloud.high);
      vec3 tone = uZone;
#ifdef DEEP
      tone = mix(uBelt, uZone, weather.z);
      // The darkest gas is seen through holes, from farther down.
      tone *= 0.5 + 0.5 * smoothstep(0.0, 0.8, weather.z);
      tone = mix(tone, uSpot, weather.w);
      if (cloud.layer > 0) tone = mix(tone, uUnder, 0.75);
      sky *= dim;
#endif
      glow += (lit + sky) * tone * cloud.thick;
    }
#ifdef DEEP
    glow += day * mix(uUnder, vec3(1.0), 0.2) * 0.42 * haze;
#endif
    float kept = exp(-take * wide);
    vec3 part = left * (1.0 - kept);
    sum += part * glow / take;
    float w = part.g;
    away += w * t;
    weigh += w;
    left *= kept;
    if (left.g < 0.008) {
      left = vec3(0.0);
      break;
    }
  }
#ifdef DEEP
  // Below the lowest place that counts it is as dark as it gets.
  if (isFloor) {
    weigh += left.g;
    away += left.g * to;
    left = vec3(0.0);
  }
#endif
  float alpha = 1.0 - left.g;
  if (alpha < 0.003) discard;
  float mean = start + away / max(weigh, 1e-6);
#ifdef HAS_AIR
  vec2 way = airReach(dir);
  vec3 airLeft;
  vec3 air = airAlong(dir, way.x, min(way.y, mean), 7, airLeft);
  sum = sum * airLeft + air * alpha * gloom(uEyeHigh);
#endif
  if (uRelBeta > 0.0) sum = relSurface(sum, uStarK, relDoppler(dir));
  // From far away the steps of depth are wider than the room between a cloud and its ground.
  mean *= 1.0 - 0.02 * smoothstep(60.0, 400.0, mean);
  outColor = vec4(sum, alpha);
#ifdef HALF
  outAway = vec4(log2(max(mean, 1e-3) * 1000.0 / uMetres / length(vRay)), 0.0, 0.0, 1.0);
#else
  gl_FragDepth = clamp(0.5 + 0.5 * groundDepth(mean * 1000.0 / uMetres / length(vRay), uDepth), 0.0, 1.0);
#endif
}
