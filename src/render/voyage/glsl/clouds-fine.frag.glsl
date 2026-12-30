// The clouds of a planet that a story goes down to: the same clouds as clouds.frag.glsl, found faster. A ray does not
// go through the air in even steps. The map of the weather says how high the clouds stand in each place, so the ray
// goes on to where the next one can be and takes small steps only inside. Lengths in kilometres.
precision highp float;
precision highp sampler3D;
#include <relativity>
#include <voyage-air>
#include <voyage-depth>
uniform mat3 uToAxis;       // turns a direction so that the planet's axis points along y
uniform samplerCube uWeatherBox;
uniform sampler3D uCloudNoise;
uniform vec3 uEyeUp;        // straight up at the eye
uniform vec2 uShell;        // the lowest and the highest cloud over the radius
uniform float uEyeHigh;     // the eye over the radius
uniform vec4 uLayers[LAYERS];  // base, top, light lost on each km, cover
uniform vec3 uCloudAt;      // the eye, by the period of the noise
uniform float uTile;        // the widest noise repeats after so many km
uniform vec3 uZone;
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

// The noise, `wide` km from one repeat to the next, no finer than `foot` km. Finer would only flicker, and it is much
// slower to read, because every look comes from another end of the memory.
vec4 puffs(vec3 at, float wide, float foot) {
  return textureLod(uCloudNoise, at / wide, log2(max(1.0, 0.45 * foot * NOISE / wide)));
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
// The points of the map are some km wide. The noise pulls its shapes apart, so that no square of it shows.
vec4 weatherAt(vec3 up, vec3 at, float foot) {
  float known = smoothstep(24.0, 6.0, foot);
  if (known > 0.0) {
    vec3 n = puffs(at, uTile * 6.0, foot).xzw - vec3(0.5, 0.5, 0.4);
    up += n * known * ASTRAY / uAirSize.x;
  }
  return textureLod(uWeatherBox, uToAxis * up, log2(max(1.0, foot / MAP_KM)));
}

// How thick the cloud is, 0 to 1 of the most, at `x` of its height over its base. The second number is its fine shape.
float cloudAt(vec3 at, float x, float cover, float known, float finest, int most) {
  float n = 0.5;
  float fine = 0.55;
  if (known > 0.0) {
    float a = puffs(at, uTile, finest).x;
    // Fields of heads, with smooth cloud between them.
    float field = puffs(at, uTile * 8.0, finest).z;
    n = mix(0.5, 0.5 + (a - 0.5) * mix(0.35, 1.25, smoothstep(0.36, 0.62, field)) + 0.55 * (field - 0.5), known);
    if (most > 0) {
      float more = smoothstep(0.5, 0.12, finest / (uTile * 0.125));
      if (more > 0.0) {
        float b = puffs(at, uTile * 0.125, finest).y;
        fine = mix(fine, b, more);
        float last = most > 1 ? smoothstep(0.5, 0.12, finest / (uTile * 0.015625)) : 0.0;
        if (last > 0.0) fine = mix(fine, 0.68 * b + 0.32 * puffs(at, uTile * 0.015625, finest).y, last);
      }
    }
  }
  // Where a cloud is thick it also stands high: heads and valleys, not a lid.
  x /= mix(0.62, clamp(0.1 + 1.3 * (n - 0.12), 0.1, 1.0), known);
  if (x > 1.0) return 0.0;
  float shape = smoothstep(0.0, 0.1, x) * (1.0 - smoothstep(0.45, 1.0, x) * 0.7);
  float gate = mix(1.0, 0.16, cover * shape);
  float d = clamp((n - gate) / 0.3, 0.0, 1.0);
  // From far away only the mean of it is left.
  d = mix(cover * shape, d, known);
  // Edges fray, and more so on top.
  float fray = (1.0 - fine) * mix(0.35, 0.62, x);
  return clamp((d - fray * (1.0 - d * 0.55)) / max(0.05, 1.0 - fray), 0.0, 1.0);
}

float forward(float c, float g) {
  float k = 1.0 + g * g - 2.0 * g * c;
  return (1.0 - g * g) / (k * sqrt(k));
}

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
  vec2 top = meet(h, c, s, uShell.y);
  vec2 base = meet(h, c, s, uShell.x);
  if (h < uShell.x) {
    vec2 land = meet(h, c, s, min(h - 0.001, 0.0));
    if (c < 0.0 && land.x <= land.y) discard;
    from = base.y;
    to = top.y;
  } else {
    to = top.y;
    if (c < 0.0 && base.x <= base.y && base.x >= 0.0) to = min(to, base.x);
  }
  if (to <= from) discard;

#ifdef HALF
  ivec2 px = ivec2(gl_FragCoord.xy) & 1;
  float jitter = (float((px.x ^ px.y) * 2 + px.y) + 0.5) / 4.0;
#else
  float jitter = 0.5;
#endif
  vec4 layer = uLayers[0];
  float tallest = layer.y - layer.x;
  vec3 left = vec3(1.0);
  vec3 sum = vec3(0.0);
  float away = 0.0;
  float weigh = 0.0;
  float toSun = dot(dir, uAirSun);
  // Light goes round in a cloud. Each time it does it is less, and knows less of where it came from.
  float phase0 = mix(forward(toSun, 0.72), forward(toSun, -0.22), 0.45);
  float phase1 = mix(forward(toSun, 0.36), 1.0, 0.45);
  float t = from;
  for (int i = 0; i < STEPS && t < to; i++) {
    float gone = start + t;
    // As small as can be seen from here, and no smaller.
    float small = clamp(gone * FINEST, 0.05, 2.5);
    float now = t + small * jitter;
    float bend = sqrt(max(0.0, r * r + 2.0 * r * c * now + now * now));
    float high = h + (2.0 * r * c * now + now * now) / (bend + r);
    vec3 up = (here + dir * now) / (uAirSize.x + high);
    vec3 at = uCloudAt + dir * (start + now);
    float foot = max(gone * uPixel, small * 0.35);
    vec4 weather = weatherAt(up, at, foot);
    float low = layer.x + weather.z * LIFT;
    float tall = tallest * mix(0.12, 1.0, weather.y * weather.y);
    float over = max(high - low - tall, low - high);
    if (over > 0.0 || weather.x <= 0.01) {
      // To the height where these clouds are, but never past the next weather.
      float slope = abs(dot(up, dir));
      float go = weather.x <= 0.01 ? 5.0 : over / max(slope, 0.02);
      t += clamp(go, small, max(5.0, gone * 0.05));
      continue;
    }
    t += small;
    float known = smoothstep(0.11, 0.025, foot / uTile);
    float x = (high - low) / tall;
    float d = cloudAt(at, x, weather.x, known, foot, 2);
    if (d <= 0.0) continue;
    float take = d * layer.z;
    float sunUp = dot(up, uAirSun);
    // How much cloud stands between here and the sun: looked for near by, and beyond as the map has it.
    float depth = 0.0;
    float done = 0.0;
    for (int k = 0; k < 2; k++) {
      float go = tallest * (k == 0 ? 0.045 : 0.16);
      float mid = done + go * 0.5;
      float x1 = x + mid * sunUp / tall;
      if (x1 < 1.0) depth += cloudAt(at + uAirSun * mid, max(x1, 0.0), weather.x, known, max(foot, go * 0.4), 0) * go;
      done += go;
    }
    float rest = max(0.0, (1.0 - x) * tall / max(sunUp, 0.15) - done);
    depth = (depth + 0.3 * weather.x * min(rest, 3.0)) * layer.z;
    // Whitest where it is thick, for the light comes back out of it.
    float once = exp(-depth);
    float twice = exp(-0.28 * depth);
    float often = exp(-0.07 * depth);
    vec3 sun = uAirLight * airSun(up * (uAirSize.x + high));
    vec3 lit = sun * smoothstep(-0.09, 0.03, sunUp) * (0.2 * phase0 * once + 0.3 * phase1 * twice + 0.22 * often);
    // At the dark edge of a cloud there is little to send light on.
    lit *= 1.0 - 0.45 * exp(-9.0 * d);
    vec3 sky = (airSky(sunUp) + uAirLight * 0.12 * smoothstep(-0.1, 0.4, sunUp)) * (0.25 + 0.75 * min(x, 1.0));
    float kept = exp(-take * small);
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
  if (alpha < 0.003) discard;
  float mean = start + away / max(weigh, 1e-6);
  vec2 way = airReach(dir);
  vec3 airLeft;
  vec3 air = airAlong(dir, way.x, min(way.y, mean), 6, airLeft);
  sum = sum * airLeft + air * alpha;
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
