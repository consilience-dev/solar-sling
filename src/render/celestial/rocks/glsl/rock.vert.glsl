#include <relativity>
#include <rock-place>
out vec2 vAt;
out vec3 vWorld;
out vec3 vOwn;
flat out vec4 vTurn;
flat out ivec2 vLayer;
flat out vec4 vMore; // size, a number of its own, how bright, and how far on its way in
void main() {
  Corner c = corner();
  vAt = c.at;
  vWorld = c.world;
  vOwn = c.own;
  vTurn = c.turn;
  vLayer = ivec2(c.layer, c.layer % 6);
  vMore = vec4(c.place.w, c.more, 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(relWorldPosition(c.world), 1.0);
}
