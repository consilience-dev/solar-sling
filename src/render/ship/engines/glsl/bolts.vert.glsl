// Lightning and sparks. Each is a strip that faces the camera and finds a new way at every beat.
in vec4 aFrom; // where it starts, and its kind
in vec4 aTo; // where it ends, and its seed
in vec3 aHow; // the share of beats it shines in, how wild it is, its width
uniform float uShare[5];
uniform vec2 uSize; // of the light behind an engine, in radii
out float vX;
out float vK;
out float vT;
flat out float vThread;

const float LEAP = 0.0;
const float RIM = 1.0;
const float LICK = 2.0;
const float SPARK = 3.0;
const float THREAD = 4.0;

float saw(float x, float s) {
  float i = floor(x);
  return mix(h1(i + s), h1(i + 1.0 + s), fract(x)) - 0.5;
}

// The corners of all three lie on corners of the strip, so that they stay sharp.
float wander(float t, float s) {
  return saw(t * 3.0, s) + 0.5 * saw(t * 8.0, s + 11.0) + 0.28 * saw(t * float(SEGMENTS), s + 23.0);
}

vec3 path(float t, float id, float life) {
  float seed = aTo.w;
  float r = aTo.x;
  vec2 off = vec2(wander(t, id), wander(t, id + 57.0));
  if (aFrom.w == LEAP) {
    vec3 way = aTo.xyz - aFrom.xyz;
    float far = length(way);
    vec3 d = way / far;
    vec3 u = normalize(cross(d, vec3(0.31, 0.9, 0.23)));
    float sag = (h1(id + 5.0) - 0.3) * 0.5;
    float hold = sin(3.14159 * t);
    return aFrom.xyz + way * t +
      far * aHow.y * (u * off.x + cross(d, u) * off.y) * min(1.0, 2.5 * hold) + vec3(0.0, 0.0, far * sag * hold);
  }
  float a = TAU * h1(id + 2.0);
  if (aFrom.w == RIM) {
    float b = a + mix(0.8, 3.4, h1(id + 3.0)) * t;
    float out_ = r * (1.1 + 0.6 * aHow.y * off.x + 0.22 * sin(3.14159 * t) * h1(id + 4.0));
    return aFrom.xyz + vec3(out_ * cos(b), out_ * sin(b), r * (0.4 + 1.1 * aHow.y * abs(off.y)));
  }
  if (aFrom.w == LICK) {
    float far = r * mix(2.0, 7.0, h1(id + 3.0)) * (0.35 + 0.85 * uPush + 1.6 * uSurge);
    float b = a + (h1(id + 4.0) - 0.5) * 3.0 * t;
    float w = r * mix(1.0, 0.25 + 0.9 * h1(id + 6.0), t);
    return aFrom.xyz + vec3(w * cos(b), w * sin(b), 0.1 * r + far * t) +
      r * aHow.y * 1.7 * vec3(off, 0.0) * min(1.0, 4.0 * t);
  }
  if (aFrom.w == THREAD) {
    // They wind round each other, half of them the other way, drawn together at first and looser toward the end.
    float way = h1(seed + 0.4) < 0.5 ? -1.0 : 1.0;
    float at = TAU * h1(seed) + way * (t * uSize.y * mix(0.1, 0.24, h1(seed + 0.2)) - uTime * mix(2.0, 4.5, h1(seed + 0.6)));
    float waist = mix(0.92, 0.4, smoothstep(0.0, 0.3, t)) + 0.75 * t * t;
    float w = r * mix(0.35, 1.05, h1(seed + 0.8)) * waist * (1.0 + 0.16 * sin(t * 17.0 - uTime * 9.0 + seed));
    return aFrom.xyz + vec3(w * cos(at), w * sin(at), r * uSize.y * t * mix(0.55, 1.0, h1(seed + 0.9)));
  }
  // A spark is thrown out sideways where the two lights meet, and carried back once the ship pushes.
  float now = max(0.0, life - 0.13 * t);
  float w = r * (0.3 + 0.7 * h1(id + 3.0) + now * mix(2.6, 1.1, uPush) * h1(id + 6.0));
  return aFrom.xyz + vec3(w * cos(a), w * sin(a), r * now * (1.0 + 5.0 * h1(id + 7.0)) * (0.5 + 2.6 * uPush + 3.0 * uSurge));
}

void main() {
  float seed = aTo.w;
  bool isSpark = aFrom.w == SPARK;
  float beat = uTime * mix(isSpark ? 1.6 : 9.0, isSpark ? 3.4 : 19.0, h1(seed)) + seed * 0.37;
  float id = mod(floor(beat), 997.0) * 1.7 + seed * 31.0;
  float f = fract(beat);
  float share = aHow.x * uShare[int(aFrom.w)] * (1.0 + 0.35 * uPush + 1.1 * uSurge);
  vK = step(h1(id), share) * (0.45 + h1(id + 9.0));
  // Lightning strikes, fades, and often strikes again along the same way.
  vK *= isSpark ? (1.0 - f) * (1.0 - f) : (1.0 - 0.8 * f) * (0.55 + 0.45 * step(0.4, h1(id + floor(f * 5.0))));
  float t = position.x;
  vThread = 0.0;
  if (aFrom.w == THREAD) {
    vThread = 1.0;
    // Always there. Light runs along it.
    float run = 0.5 + 0.5 * sin(t * uSize.y * 0.9 * h1(seed + 1.0) - uTime * 16.0 + seed);
    vK = aHow.x * uShare[4] * (0.45 + 0.75 * run * run) * (0.5 + 0.5 * uPush + 0.7 * uSurge) * uFlare;
  }
  vT = t;
  vX = position.y;
  if (vK <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  const float STEP = 1.0 / float(SEGMENTS);
  vec3 p = (modelViewMatrix * vec4(path(t, id, f), 1.0)).xyz;
  vec3 before = (modelViewMatrix * vec4(path(max(0.0, t - STEP), id, f), 1.0)).xyz;
  vec3 after = (modelViewMatrix * vec4(path(min(1.0, t + STEP), id, f), 1.0)).xyz;
  vec3 side = normalize(cross(after - before, p) + vec3(1e-6, 0.0, 0.0));
  float wide = aHow.z * length(modelViewMatrix[0].xyz);
  // Never thinner than the screen can show. What it gains in width it gives in light.
  float least = LEAST * -p.z;
  vK *= min(1.0, wide / least);
  p += side * max(wide, least) * position.y;
  gl_Position = projectionMatrix * vec4(p, 1.0);
}
