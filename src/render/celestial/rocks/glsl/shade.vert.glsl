// A rock as the sun sees it.
#include <rock-place>
uniform mat4 uSunView;
void main() {
  Corner c = corner();
  gl_Position = uSunView * vec4(mix(c.world, c.place.xyz, SHRINK), 1.0);
  // What is before the box still throws its shadow into it.
  gl_Position.z = max(gl_Position.z, -1.0);
}
