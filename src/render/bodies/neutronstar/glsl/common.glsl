#include <common>
#include <noise>
#include <relativity>
// Shared by every neutron star material. Lengths are in units of the drawn star radius.
// "Magnetic frame": +z is the magnetic axis, so the poles and both beams sit on z.

uniform mat3 uMag;       // magnetic frame to object space
uniform float uRadius;   // drawn radius, object units
uniform float uTempK;
uniform float uClock;
uniform float uSeed;
uniform vec3 uBlue;      // star colour, largest channel 1
uniform vec3 uTint;      // outer colour of the field and halo

// Unit direction from the observer to a rest-frame world position.
vec3 nsRay(vec3 world) {
  return isOrthographic ? -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2])
                        : normalize(world - cameraPosition);
}

// World direction to the magnetic frame. The object may be rotated and uniformly scaled.
vec3 nsToMag(mat4 model, vec3 dir) {
  return transpose(uMag) * normalize(transpose(mat3(model)) * dir);
}

// Colour and brightness change of the star's light for a moving observer.
vec3 nsDoppler(vec3 dRest) {
  if (uRelBeta == 0.0) return vec3(1.0);
  return relBlackbody(uTempK, relDoppler(dRest)) / max(relBlackbody(uTempK, 1.0), 0.01);
}
