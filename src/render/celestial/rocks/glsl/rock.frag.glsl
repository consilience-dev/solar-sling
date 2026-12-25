#include <common>
#include <relativity>
#include <rock-face>
#include <rock-shadow>
uniform sampler2DArray uNormals;
uniform sampler2DArray uTints;
uniform sampler2DArray uHighA;
uniform sampler2DArray uHighB;
uniform sampler2D uGrain;
uniform float uFinest; // 0 leaves the finest grain out
uniform float uShare;  // of the pictures that the face itself fills
uniform vec3 uLow;
uniform vec3 uHigh;
uniform vec3 uDust;
uniform vec3 uSunWay;
uniform vec3 uSun;
uniform float uSunK;
uniform vec3 uBackWay;
uniform vec3 uBack;
uniform vec3 uSkyUp;
uniform vec3 uSkyDown;
#ifdef RINGS
// Rings of light near by: middle and radius, the way through, and their light.
uniform vec4 uRing[RINGS];
uniform vec3 uRingAxis[RINGS];
uniform vec3 uRingLight[RINGS];
#endif
in vec2 vAt;
in vec3 vWorld;
in vec3 vOwn;
flat in vec4 vTurn;
flat in ivec2 vLayer;
flat in vec3 vSun;
flat in vec4 vMore;
out vec4 outColor;
#include <rock-marks>

vec3 turned(vec3 v, vec4 q) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec3 turnedBack(vec3 v, vec4 q) { return turned(v, vec4(-q.xyz, q.w)); }

// The slope of the grain in the rock's own axes, and its height. Seen on the two sides that face it most.
vec4 grainAt(vec3 p, vec3 dx, vec3 dy, vec3 n) {
  vec3 w = pow(abs(n), vec3(6.0));
  ivec3 a = w.x > w.y && w.x > w.z ? ivec3(0, 1, 2) : w.y > w.z ? ivec3(1, 2, 0) : ivec3(2, 0, 1);
  ivec3 c = w.x < w.y && w.x < w.z ? ivec3(0, 1, 2) : w.y < w.z ? ivec3(1, 2, 0) : ivec3(2, 0, 1);
  ivec3 b = 3 - a - c;
  vec4 s = textureGrad(uGrain, vec2(p[a.y], p[a.z]), vec2(dx[a.y], dx[a.z]), vec2(dy[a.y], dy[a.z]));
  vec4 t = textureGrad(uGrain, vec2(p[b.y], p[b.z]) + 0.37, vec2(dx[b.y], dx[b.z]), vec2(dy[b.y], dy[b.z]));
  // The third side is left out, so the second fades to nothing where they change places.
  vec2 k = clamp((vec2(w[a.x], w[b.x]) - w[c.x]) / max(w[a.x], 1e-5), 0.0, 1.0);
  k /= k.x + k.y;
  vec4 o = vec4(0.0);
  s.xy = s.xy * 2.0 - 1.0;
  t.xy = t.xy * 2.0 - 1.0;
  o[a.y] += k.x * s.x; o[a.z] += k.x * s.y;
  o[b.y] += k.y * t.x; o[b.z] += k.y * t.y;
  o.w = k.x * s.z + k.y * t.z - 0.5;
  return o;
}

// How much of a light the rock itself lets through to this place.
float open8(vec4 a, vec4 b, vec3 l, vec3 up, vec3 u, vec3 v, float soft) {
  float turn = atan(dot(l, v), dot(l, u)) / (0.25 * PI);
  turn = turn < 0.0 ? turn + 8.0 : turn;
  int i = int(turn) & 7, j = (i + 1) & 7;
  float high = mix(i < 4 ? a[i] : b[i - 4], j < 4 ? a[j] : b[j - 4], fract(turn)) * 2.0 - 1.0;
  return smoothstep(-soft, soft, dot(l, up) - high - 0.4 * soft);
}

void main() {
  vec3 st = vec3((vAt * 0.5 + 0.5) * uShare + 0.5 - 0.5 * uShare, float(vLayer.x));
  float size = vMore.x;
  vec3 up = faceWay(vLayer.y, vAt), u, v, w;
  faceAxes(vLayer.y, u, v, w);
  u = normalize(u - up * dot(u, up));
  v = cross(up, u);
  vec2 lean = texture(uNormals, st).xy;
  vec3 plain = normalize(lean.x * u + lean.y * v + sqrt(max(1.0 - dot(lean, lean), 0.01)) * up);
  vec4 tint = texture(uTints, st);
  vec4 highA = texture(uHighA, st), highB = texture(uHighB, st);

  // Grain at three sizes, in metres, and each one fades by itself where it gets finer than the pixels.
  vec3 own = vOwn * size + vMore.y * 37.0;
  vec3 dx = dFdx(vOwn) * size, dy = dFdy(vOwn) * size;
  vec4 grain = COARSE * grainAt(own * PER_METRE.x, dx * PER_METRE.x, dy * PER_METRE.x, plain)
             + MIDDLE * grainAt(own.yzx * PER_METRE.y, dx.yzx * PER_METRE.y, dy.yzx * PER_METRE.y, plain.yzx).zxyw;
  if (uFinest > 0.0) grain += FINE * grainAt(own.zxy * PER_METRE.z, dx.zxy * PER_METRE.z, dy.zxy * PER_METRE.z, plain.zxy).yzxw;
  vec3 slope = grain.xyz;
  vec3 n = normalize(plain - (slope - plain * dot(slope, plain)));

  vec3 rock = mix(uLow, uHigh, clamp(0.55 * tint.x + 0.7 * tint.w - 0.12 + 0.55 * grain.w, 0.0, 1.0));
  rock = mix(rock, uDust, clamp(tint.y * (0.75 + 0.2 * tint.w), 0.0, 0.8));
  rock *= 1.0 + 0.6 * tint.z * smoothstep(-0.15, 0.25, grain.w);
#ifdef GROUND
  // The dust of a place gives ground its colour: dark and brown, or pale and grey.
  rock *= mix(vec3(0.5, 0.45, 0.42), vec3(1.42, 1.46, 1.52), tint.w);
#endif
  // Some are greyer than others.
  rock = mix(rock, vec3(dot(rock, vec3(0.3, 0.55, 0.15))), GREY * vMore.y) * vMore.z;

  vec3 glow = vec3(0.0);
#ifdef MARKS
  // Marks of hits lie in the world's axes. Only a rock that stands still can carry them.
  if (vMore.w > 0.5) {
    vec3 out_ = turned(n, vTurn);
    scarAt(vWorld, turned(up, vTurn), rock, out_, glow);
    n = turnedBack(out_, vTurn);
  }
#endif

  vec3 sun = turnedBack(vSun, vTurn), back = turnedBack(uBackWay, vTurn);
  vec3 eye = normalize(cameraPosition - vWorld), see = turnedBack(eye, vTurn);
  float shade = open8(highA, highB, sun, up, u, v, SOFT);
  float facing = dot(n, sun);
  if (shade * facing > 0.0) {
    // The boxes lie along the light at the eye. Where a near sun shines another way, their shadows would be wrong.
    float same = smoothstep(0.93, 0.98, dot(vSun, uSunWay));
    shade *= mix(1.0, rockShade(vWorld, (turned(plain, vTurn) + vSun) * LIFT), same) * shipShade(vWorld, vSun);
  }
  // Bare dust throws light back the way it came, so a rock does not darken to its edge as a ball of chalk would.
  float mu0 = max(facing, 0.0), mu = max(dot(n, see), 0.0);
  float lit = mix(mu0, 2.0 * mu0 / (mu0 + mu + 0.15), DUSTY);
  vec4 closed = max(highA * 2.0 - 1.0, 0.0), closed2 = max(highB * 2.0 - 1.0, 0.0);
  float air = 1.0 - (dot(closed, closed) + dot(closed2, closed2)) / 8.0;
  air *= air * smoothstep(-0.5, 0.15, grain.w);
  vec3 out3 = turned(n, vTurn);
  vec3 light = uSun * lit * shade;
  light += uBack * max(dot(n, back), 0.0) * open8(highA, highB, back, up, u, v, SOFT * 2.0);
  light += mix(uSkyDown, uSkyUp, out3.y * 0.5 + 0.5) * air;
  // Light that comes off the sunny ground close by.
  light += uSun * BOUNCE * rock * air * max(dot(up, sun) + 0.35, 0.0) * (1.0 - shade * mu0);
#ifdef RINGS
  for (int i = 0; i < RINGS; i++) {
    if (uRingLight[i] == vec3(0.0)) continue;
    vec3 off = vWorld - uRing[i].xyz;
    vec3 inPlane = off - uRingAxis[i] * dot(off, uRingAxis[i]);
    // The light comes from the nearest point of the ring.
    vec3 way = uRing[i].xyz + normalize(inPlane + 1e-4) * uRing[i].w - vWorld;
    float d = length(way) / RING_REACH;
    light += uRingLight[i] * saturate1(dot(out3, way) / max(length(way), 1e-3)) / (1.0 + d * d * d) * air;
  }
#endif
  float D = relDoppler(-eye);
  outColor = vec4(relSurface(rock * light + glow, uSunK, D), 1.0);
}
