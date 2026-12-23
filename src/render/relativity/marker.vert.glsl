#include <relativity>
in vec3 aCode;
out vec3 vCode;

void main() {
  vCode = aCode;
  gl_Position = projectionMatrix * viewMatrix * vec4(relWorldPosition(position), 1.0);
  gl_PointSize = MARKER_PX;
}
