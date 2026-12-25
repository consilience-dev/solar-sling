// A rock as the sun sees it.
#include <rock-place>
uniform mat4 uSunView;
void main() {
  gl_Position = uSunView * vec4(corner().world, 1.0);
  // What is before the box still throws its shadow into it.
  gl_Position.z = max(gl_Position.z, -1.0);
}
