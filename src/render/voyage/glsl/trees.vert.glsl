// A wood: every tree is one copy of a few shapes. Each shape is for one range of distances, and trees out of it fold up.
#include <relativity>
#include <voyage-air>
#include <voyage-depth>
uniform vec3 uTileAt;     // the middle of the square from the planet's middle, km
uniform vec3 uAnchor;     // the same in metres, by the pattern's period
uniform vec3 uUp;
uniform float uMetres;    // in a unit of the scene
uniform vec4 uDepth;      // see voyage/depth.ts
uniform vec4 uRange;      // m from the eye: this shape begins to come in, is there, begins to go, is gone
in vec4 aPart;            // the way out of the crown's middle, and 0 on wood, 1 in the crown, 2 on a spray of leaves
in vec3 aSpray;           // the place on a spray, -1 to 1, and which one it is
in vec4 aTree;            // the foot of the tree in the square, m, and its height, m
in vec4 aNature;          // turn, shape, colour, how far in the wood
out vec3 vNormal;
out vec3 vOut;
out vec3 vPattern;
out vec3 vToEye;
out vec3 vSpray;
out vec4 vLook;           // height on the tree 0 to 1, leaves, colour, how far in the wood
out vec2 vShow;           // how much of it is there, and the number that decides which pixels
out vec3 vAirLight;
out vec3 vAirLeft;
out float vFar;

void main() {
  vec3 foot = (modelMatrix * vec4(aTree.xyz, 1.0)).xyz;
  float far = distance(foot, cameraPosition) * uMetres;
  float show = smoothstep(uRange.x, uRange.y, far) * (1.0 - smoothstep(uRange.z, uRange.w, far));
  if (show <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec3 east = normalize(vec3(uUp.z, 0.0, -uUp.x));
  vec3 north = cross(uUp, east);
  float turn = aNature.x * 6.2831853;
  vec2 cs = vec2(cos(turn), sin(turn));
  // Some stand narrow and high, others wide.
  float wide = mix(0.8, 1.3, aNature.y);
  vec3 p = position * vec3(wide, 1.0, wide * mix(0.88, 1.12, fract(aNature.y * 7.0)));
  vec3 n = normal / vec3(wide, 1.0, wide);
  p.xz = vec2(cs.x * p.x - cs.y * p.z, cs.y * p.x + cs.x * p.z);
  n.xz = vec2(cs.x * n.x - cs.y * n.z, cs.y * n.x + cs.x * n.z);
  vec3 o = aPart.xyz;
  o.xz = vec2(cs.x * o.x - cs.y * o.z, cs.y * o.x + cs.x * o.z);
  mat3 stand = mat3(east, uUp, -north);
  vec3 own = aTree.xyz + stand * p * aTree.w;
  vec3 here = (modelMatrix * vec4(own, 1.0)).xyz;
  vec3 toEye = cameraPosition - here;
  float d = length(toEye);
  vToEye = toEye / d;
  vFar = d * uMetres;
  vNormal = normalize(stand * n);
  vOut = stand * o;
  vPattern = uAnchor + own;
  vSpray = vec3(aSpray.xy, aSpray.z + floor(aNature.y * 255.0));
  vLook = vec4(position.y, aPart.w, aNature.z, aNature.w);
  vShow = vec2(show, far > uRange.y ? 1.0 : -1.0);
  vec2 way = airReach(-vToEye);
  vAirLight = airAlong(-vToEye, way.x, min(way.y, vFar * 0.001), 3, vAirLeft);
  gl_Position = projectionMatrix * viewMatrix * vec4(relWorldPosition(here), 1.0);
  gl_Position.z = groundDepth(gl_Position.w, uDepth) * gl_Position.w;
}
