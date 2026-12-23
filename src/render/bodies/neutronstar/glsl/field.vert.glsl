#include <neutronstar/common>
// position.x runs along the line 0..1, position.y is the side -1 or 1.
in vec4 aLine;   // reach in radii, azimuth, random 0..1, 1 for a magnetar arc
uniform vec2 uResolution;
uniform float uTwist;
uniform float uSpread;   // scales how far the lines reach out from the surface
uniform float uWidth;
uniform float uMinPx;
uniform float uArcWidth;
uniform float uArcRate;
uniform float uCrackle;
uniform vec3 uBurst;
out vec2 vUv;
out vec3 vRest;
out vec3 vLocal;       // magnetic frame
flat out vec4 vLine;
flat out float vArcLife;
flat out vec3 vToEye;    // star to observer, magnetic frame
out float vThin;

vec3 dipole(float reach, float azimuth, float s) {
  float start = asin(sqrt(1.0 / reach));
  float polar = mix(start, PI - start, s);
  float sine = sin(polar);
  float r = reach * sine * sine;
  float a = azimuth + uTwist * r;
  return r * vec3(sine * cos(a), sine * sin(a), cos(polar));
}

// A jagged path that jumps to a new shape many times a second.
vec2 crackle(float s, float seed, float tick) {
  vec2 p = vec2(0.0);
  float amp = 1.0;
  float freq = 5.0;
  for (int i = 0; i < 3; i++) {
    float x = s * freq;
    float cell = floor(x);
    vec2 a = hash22(vec2(cell + 17.0 * float(i), seed * 91.0 + tick));
    vec2 b = hash22(vec2(cell + 1.0 + 17.0 * float(i), seed * 91.0 + tick));
    p += amp * (mix(a, b, x - cell) - 0.5);
    freq *= 2.3;
    amp *= 0.55;
  }
  return p;
}

void main() {
  float s = position.x;
  float reach = 1.0 + (aLine.x - 1.0) * uSpread;
  float azimuth = aLine.y;
  float width = uWidth;
  vec3 offset = vec3(0.0);
  vLine = aLine;
  vArcLife = 1.0;
  if (aLine.w > 0.5) {
    float beat = uClock * uArcRate * mix(0.7, 1.4, aLine.z) + 7.0 * aLine.z;
    float life = floor(beat);
    vec3 k = hash33(vec3(life, 13.0 * aLine.z, uSeed));
    azimuth += TAU * k.x;
    reach = mix(1.8, reach, k.y * k.y);
    float from = 0.65 * k.z * step(0.4, k.x);
    s = mix(from, from + mix(0.35, 1.0 - from, k.y), s);
    float tick = floor(uClock * uCrackle + 5.0 * aLine.z);
    vec2 jag = crackle(s, aLine.z, tick) * 0.34 * sqrt(reach) * smoothstep(0.0, 0.12, position.x) *
               smoothstep(1.0, 0.88, position.x);
    offset = vec3(cos(azimuth), sin(azimuth), 0.0) * jag.x + vec3(-sin(azimuth), cos(azimuth), 0.6) * jag.y;
    float age = fract(beat);
    vArcLife = smoothstep(0.0, 0.08, age) * smoothstep(1.0, 0.45, age) *
               mix(0.55, 1.0, hash11(tick + 40.0 * aLine.z)) * step(0.3 - uBurst.x, k.y * 0.6 + k.z * 0.4);
    // Both ends thin out to nothing.
    width = uArcWidth * (0.15 + 0.85 * smoothstep(0.0, 0.25, position.x) * smoothstep(1.0, 0.75, position.x));
  }
  const float STEP = 0.006;
  vec3 local = dipole(reach, azimuth, s);
  vec3 along = dipole(reach, azimuth, s + STEP) - dipole(reach, azimuth, s - STEP);
  local += offset;
  vLocal = local;

  mat3 toWorld = mat3(modelMatrix) * uMag;
  vec3 world = modelMatrix[3].xyz + toWorld * local * uRadius;
  vec3 side = cross(normalize(toWorld * along), nsRay(world));
  side /= max(length(side), 0.05);
  float w = (projectionMatrix * viewMatrix * vec4(world, 1.0)).w;
  float pxPerUnit = 0.5 * uResolution.y * projectionMatrix[1][1] / max(w, 1e-4);
  float wanted = width * uRadius * length(modelMatrix[0].xyz) * (0.7 + 0.06 * length(local));
  float drawn = max(wanted, uMinPx / pxPerUnit);
  vThin = pow(wanted / drawn, 0.55);
  world += side * position.y * drawn;

  vToEye = -nsToMag(modelMatrix, nsRay(modelMatrix[3].xyz));
  vUv = vec2(aLine.w > 0.5 ? position.x : s, position.y);
  vRest = world;
  gl_Position = projectionMatrix * viewMatrix * vec4(relWorldPosition(world), 1.0);
}
