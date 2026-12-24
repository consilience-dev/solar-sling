// The rings of a planet, worked out for every point of the picture, so that they have no edges of their own at any
// distance. Lengths in kilometres.
precision highp float;
#include <relativity>
#include <voyage-air>
#include <voyage-depth>
#include <voyage-rings>
uniform float uPixel;
uniform float uMetres;
uniform vec4 uDepth;
uniform float uStarK;
uniform vec3 uTone;         // the colour of the ice
in vec3 vRay;
out vec4 outColor;

void main() {
  vec3 seen = relUnaberrate(normalize(vRay));
  vec3 dir = uToAxis * seen;
  vec3 eye = uToAxis * uAirEye;
  vec3 sun = uToAxis * uAirSun;
  float t = -eye.y / dir.y;
  if (!(t > 0.0) || t > 1e12) discard;
  vec2 flatAt = eye.xz + dir.xz * t;
  float r = length(flatAt);
  float mu = max(1e-4, abs(dir.y));
  // How much of the rings one point of the picture covers, along the ground and across.
  float foot = t * uPixel;
  float along = abs(dot(flatAt / r, dir.xz)) / mu;
  vec2 ring = ringAt(r, foot * max(1.0, along));
  if (ring.x <= 0.0005) discard;
  // The planet itself stands before them, or throws its shadow on them.
  float b = dot(eye, dir);
  vec3 low = eye - dir * b;
  float gap = dot(low, low) - uAirSize.x * uAirSize.x;
  if (gap < 0.0 && b < 0.0 && t > -b - sqrt(-gap)) discard;
  vec3 at = vec3(flatAt.x, 0.0, flatAt.y);
  float toSun = dot(at, sun);
  float off = length(at - sun * toSun);
  float day = toSun > 0.0 ? 1.0 : smoothstep(uAirSize.x, uAirSize.x + max(120.0, foot), off);

  // Light goes into a sheet of loose ice and comes back out of it, or through it to the other side.
  float mu0 = max(0.01, abs(sun.y));
  float tau = ring.x;
  bool isLit = sun.y * eye.y > 0.0;
  float gives = mu0 / (mu0 + mu) * (1.0 - exp(-tau * (1.0 / mu0 + 1.0 / mu)));
  if (!isLit) {
    float k = abs(mu0 - mu) < 1e-3 ? 1e-3 : mu0 - mu;
    gives = max(0.0, mu0 / k * (exp(-tau / mu0) - exp(-tau / mu))) + 0.02 * (1.0 - exp(-tau));
  }
  // Ice sends most light back to where it came from.
  float back = dot(dir, sun);
  float phase = 0.55 + 0.45 * smoothstep(0.9, -1.0, back) + 0.6 * smoothstep(0.8, 1.0, back) * exp(-tau);
  vec3 sum = uAirLight * uTone * ring.y * gives * phase * day * 0.62;
  float alpha = 1.0 - exp(-tau / mu);
  if (uRelBeta > 0.0) sum = relSurface(sum, uStarK, relDoppler(seen));
  outColor = vec4(sum, alpha);
  gl_FragDepth = clamp(0.5 + 0.5 * groundDepth(t * 1000.0 / uMetres / length(vRay), uDepth), 0.0, 1.0);
}
