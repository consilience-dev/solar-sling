#include <relativity>
#include <voyage-air>
#include <voyage-depth>
uniform vec3 uGlide;      // where a piece begins to lie down on its parent and where it has, and how much of it is new
uniform vec3 uTileAt;     // the middle of the piece from the planet's middle, km
uniform vec3 uAnchor;     // the same in metres, by the pattern's period
uniform float uCell;      // m between the points of the piece
uniform float uMetres;    // in a unit of the scene
uniform vec4 uDepth;      // see voyage/depth.ts
#ifdef HAS_MAP
uniform sampler2D uMap;
uniform vec3 uMapMean;
#endif
#ifdef RELIEF
uniform vec3 uTileEast;   // at the middle of the piece: east, and level away from the planet's axis
uniform vec3 uTileOut;
uniform vec2 uTileFlat;   // m from the axis, and over the equator
centroid out vec2 vTurn;  // longitude and latitude from the middle of the piece, radians
#endif
uniform float uHeight;    // of the middle of the piece, m
centroid out float vCell;
centroid out float vHeight;
in vec3 aToParent;
in vec4 aNormal;
in vec4 aParentNormal;
in vec4 aTone;
in vec4 aParentTone;
#if defined(FOREST) || defined(SEA)
in vec4 aCover;          // trees and water, each of the piece itself and of its parent
#endif
#ifdef FOREST
centroid out float vCover;
#endif
#ifdef SEA
centroid out float vWater;
#endif
// Taken inside the triangle: from afar many are smaller than a pixel, and their edges would run off to wild colours.
centroid out vec3 vNormal;
centroid out vec3 vTone;
centroid out vec3 vPattern;
centroid out vec3 vToEye;
centroid out vec3 vSun;
centroid out vec3 vSky;
centroid out vec3 vAirLight;
centroid out vec3 vAirLeft;
centroid out vec3 vUp;
centroid out float vFar;

void main() {
  vec3 here = (modelMatrix * vec4(position, 1.0)).xyz;
  float far = distance(here, cameraPosition);
  float glide = max(uGlide.z, smoothstep(uGlide.x, uGlide.y, far));
  vec3 own = position + aToParent * glide;
  here = (modelMatrix * vec4(own, 1.0)).xyz;
  vec3 toEye = cameraPosition - here;
  far = length(toEye);
  vToEye = toEye / far;
  vFar = far * uMetres;
  vNormal = mix(aNormal.xyz, aParentNormal.xyz, glide);
  vec4 tone = mix(aTone, aParentTone, glide);
  vTone = tone.rgb * tone.rgb;
#ifdef FOREST
  vCover = mix(aCover.x, aCover.y, glide);
#endif
#ifdef SEA
  vWater = mix(aCover.z, aCover.w, glide);
#endif
  vPattern = uAnchor + own;
  vCell = uCell * (1.0 + glide);
  // Of the ground over the planet's radius, by a difference that stays exact.
  float middle = length(uTileAt) * 1000.0;
  vHeight = uHeight + dot(own, own + uTileAt * 2000.0) / (length(uTileAt * 1000.0 + own) + middle);
#ifdef RELIEF
  // By differences, which stay exact where a longitude itself would be off by metres.
  float e = dot(own, uTileEast);
  float o = dot(own, uTileOut);
  float flatNow = length(vec2(uTileFlat.x + o, e));
  float more = (o * (2.0 * uTileFlat.x + o) + e * e) / (flatNow + uTileFlat.x);
  vTurn.x = atan(e, uTileFlat.x + o);
  vTurn.y = atan(own.y * uTileFlat.x - more * uTileFlat.y, flatNow * uTileFlat.x + (uTileFlat.y + own.y) * uTileFlat.y);
#endif

  vec3 place = uTileAt + own * 0.001;
  float r = length(place);
  vec3 up = place / r;
  vUp = up;
#ifdef HAS_MAP
  vec2 at = vec2(0.5 + atan(up.x, up.z) / 6.28318531, 0.5 + asin(clamp(up.y, -1.0, 1.0)) / 3.14159265);
  vec3 seen = textureLod(uMap, at, 0.0).rgb;
  vTone *= mix(vec3(1.0), seen / uMapMean, 0.85);
#endif
  float sunUp = dot(up, uAirSun);
  vSun = uAirLight * airSun(place) * aNormal.w * smoothstep(-0.006, 0.006, sunUp);
  vSky = airSky(sunUp) * tone.a + uAirLight * 0.0025;
#ifdef HAS_AIR
  vec2 way = airReach(-vToEye);
  vAirLight = airAlong(-vToEye, way.x, min(way.y, vFar * 0.001), GROUND_STEPS, vAirLeft);
#else
  vAirLight = vec3(0.0);
  vAirLeft = vec3(1.0);
#endif

  gl_Position = projectionMatrix * viewMatrix * vec4(relWorldPosition(here), 1.0);
  gl_Position.z = groundDepth(gl_Position.w, uDepth) * gl_Position.w;
}
