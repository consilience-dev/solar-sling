in float aIndex;
uniform float uRelease; // index of the point where the anchor lets go
uniform float uNow; // index the ghost has reached
uniform float uPixelRatio;
out float vAlpha;
out float vAfter;
flat out int vKind; // 0 dot, 1 release mark, 2 the ghost itself

const float DOT_PX = 4.0;
const float MARK_PX = 22.0;
const float GHOST_PX = 17.0;

void main() {
  vKind = aIndex == uRelease ? 1 : (aIndex == floor(uNow) ? 2 : 0);
  vAfter = step(uRelease, aIndex);
  // Dots the ghost has passed fade, so the eye follows it forward.
  vAlpha = vKind == 0 ? (aIndex < uNow ? 0.3 : 0.75) : 1.0;
  // Every second point is left out, which makes the line dotted.
  float size = vKind == 1 ? MARK_PX : (vKind == 2 ? GHOST_PX : DOT_PX * step(0.5, mod(aIndex, 2.0)));
  gl_PointSize = size * uPixelRatio;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
