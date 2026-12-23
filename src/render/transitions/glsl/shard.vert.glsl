#include <ship-common>
// One instance per piece of the hull: it leaves the centre, slows down in the thin gas and keeps tumbling.
in float aRim;   // 0 in the middle of the plate, 1 at its torn edge
in vec4 aFlight; // direction, speed
in vec4 aSpin;   // axis, turns per second
in vec4 aLook;   // size, warmth 0..1, start angle, stretch
uniform float uAge;
uniform float uBrake;
out vec3 vWorld;
out vec3 vNormal;
out float vWarm;
out float vHot;
out float vRim;

vec3 turnAbout(vec3 p, vec3 axis, float a) {
  float c = cos(a);
  return p * c + cross(axis, p) * sin(a) + axis * dot(axis, p) * (1.0 - c);
}

void main() {
  float a = aLook.z + 6.2831853 * aSpin.w * uAge;
  vec3 p = turnAbout(position * vec3(1.0, 1.0, aLook.w) * aLook.x, aSpin.xyz, a);
  vec3 n = turnAbout(normal, aSpin.xyz, a);
  p += aFlight.xyz * (0.35 + aFlight.w * (1.0 - exp(-uBrake * uAge)) / uBrake);
  vec4 world = modelMatrix * vec4(p, 1.0);
  vWorld = world.xyz;
  vNormal = mat3(modelMatrix) * n;
  vWarm = aLook.y;
  vRim = aRim;
  vHot = exp(-uAge * (1.9 + 1.2 * aLook.x));
  gl_Position = projectionMatrix * viewMatrix * world;
}
