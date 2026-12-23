#include <ship-common>
const int POINTS = TRAIL_POINTS;
in vec3 aRibbon; // point index, side (-1 or 1), ribbon id
uniform vec3 uTrail[POINTS]; // relative to the ship, even spacing
uniform vec3 uNozzle[3]; // current exhaust openings, relative to the ship
uniform vec4 uRibbon[3]; // sideways offset, head half-width, tail half-width, brightness
uniform vec3 uUp;
uniform vec3 uDrop; // axis along which directions are dropped onto the disc plane
uniform float uNearFade;
uniform vec2 uResolution;
uniform float uMinHalfPx;
uniform float uScale;
out vec2 vUv;
out float vRibbon;
out float vFade;
void main() {
  int i = int(aRibbon.x + 0.5);
  int id = int(aRibbon.z + 0.5);
  float t = aRibbon.x / float(POINTS - 1);
  vec3 tangent = uTrail[min(i + 1, POINTS - 1)] - uTrail[max(i - 1, 0)];
  tangent = normalize(tangent + vec3(0.0, 0.0, 1e-5));
  vec4 r = uRibbon[id] * vec4(vec3(uScale), 1.0);
  vec3 flat_ = tangent - uDrop * dot(tangent, uUp) / dot(uDrop, uUp);
  vec3 path = uTrail[i] + normalize(cross(uUp, flat_) + 1e-5) * r.x * mix(1.0, 0.5, t);
  vec3 local = mix(uNozzle[id] + (uTrail[i] - uTrail[0]), path, smoothstep(0.0, 0.5, t));
  vec3 world = (modelMatrix * vec4(local, 1.0)).xyz;
  vec3 v = shipViewDir(world);
  vec3 across = cross(tangent, v);
  float len = length(across);
  across = len > 1e-3 ? across / len : uUp;
  float width = mix(r.y, r.z, sqrt(t)) * smoothstep(-0.02, 0.03, t);
  // Zoomed out, a ribbon thinner than the pixel grid would break into beads: hold its width and dim it instead.
  float perPx = 2.0 / (projectionMatrix[1][1] * uResolution.y) * (isOrthographic ? 1.0 : distance(world, cameraPosition));
  float drawn = max(width, uMinHalfPx * perPx);
  world += across * aRibbon.y * drawn;
  vUv = vec2(t, aRibbon.y);
  vRibbon = aRibbon.z;
  vFade = r.w * width / drawn * (isOrthographic ? 1.0 : smoothstep(uNearFade * 0.35, uNearFade, distance(world, cameraPosition)));
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
