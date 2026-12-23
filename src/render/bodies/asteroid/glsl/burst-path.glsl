// Closed-form flight of one fragment: launched at speed, slowed by drag, gone at the end of its life.
#include <common>
uniform float uClock;
in vec4 aOrigin; // world position, birth time
in vec4 aLaunch; // velocity, life
in float aSize;
const float DRAG = 1.7;

float burstAge() { return uClock - aOrigin.w; }

vec3 burstPosition(float age) {
  return aOrigin.xyz + aLaunch.xyz * (1.0 - exp(-DRAG * max(age, 0.0))) / DRAG;
}

float burstScale(float age) {
  float t = age / max(aLaunch.w, 1e-3);
  return t < 0.0 || t >= 1.0 ? 0.0 : aSize * (1.0 - smoothstep(0.55, 1.0, t));
}
