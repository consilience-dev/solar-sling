#include <relativity>
#include <rock-place>
uniform vec3 uSunWay;
uniform vec4 uSunAt; // the sun's place, if the last number is not 0
out vec2 vAt;
out vec3 vWorld;
out vec3 vOwn;
flat out vec4 vTurn;
flat out ivec2 vLayer;
flat out vec3 vSun; // the way to the sun from this rock
flat out vec4 vMore; // size, a number of its own, how bright, and 1 if marks can be on it
void main() {
  Corner c = corner();
  vAt = c.at;
  vWorld = c.world;
  vOwn = c.own;
  vTurn = c.turn;
  vLayer = ivec2(c.layer, c.layer % 6);
  vMore = vec4(c.place.w, c.more, c.isMarked);
  vSun = uSunAt.w > 0.0 ? normalize(uSunAt.xyz - c.place.xyz) : uSunWay;
  gl_Position = projectionMatrix * viewMatrix * vec4(relWorldPosition(c.world), 1.0);
}
