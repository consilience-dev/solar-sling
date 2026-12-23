// A line as a chain of screen-space quads. Each vertex knows both ends of its segment.
#include <relativity>
uniform vec3 uObserver;
uniform vec2 uViewport;
uniform float uPixelScale;
in vec3 aOther;
in vec2 aSide;   // x = which edge of the line, y = which end of the segment
out float vAcross;
out vec3 vColor;

void main() {
  vec4 here = projectionMatrix * viewMatrix * vec4(relWorldPosition(position), 1.0);
  vec4 there = projectionMatrix * viewMatrix * vec4(relWorldPosition(aOther), 1.0);
  float D = relDoppler(normalize(position - uObserver));
  // A diagnostic: the colour shifts but the brightness does not, so the lines show in the dark rear.
  vec3 c = relBlackbody(GRID_TEMP_K, D);
  vColor = GRID_LEVEL * c / max(c.r, max(c.g, max(c.b, 1e-12)));
  vAcross = aSide.x * GRID_HALF_PX;
  if (here.w <= 0.0 || there.w <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);  // behind the camera
    return;
  }
  vec2 along = (there.xy / there.w - here.xy / here.w) * uViewport;
  vec2 across = vec2(-along.y, along.x) / max(length(along), 1e-6);
  here.xy += across * aSide.x * aSide.y * GRID_HALF_PX * uPixelScale * 2.0 / uViewport * here.w;
  gl_Position = here;
}
