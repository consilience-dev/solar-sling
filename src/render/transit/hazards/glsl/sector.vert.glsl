// A slice of a ring around a body: position.x runs along the angle, position.y from inner to outer radius.
in vec4 iFrame; // centre.xy, inner radius, outer radius (su)
in vec4 iArc; // middle angle, half width, kind, seed
in vec4 iParams;
in vec4 iMore;
uniform float uPad; // su added on every side for soft light and line width
uniform float uSegments;
out vec2 vLocal;
flat out vec4 vFrame;
flat out vec4 vArc;
flat out vec4 vParams;
flat out vec4 vMore;

void main() {
  float r = position.y > 0.5 ? iFrame.w + uPad : max(iFrame.z - uPad, 0.0);
  float halfWidth = min(iArc.y + uPad / max(r, 1e-3), 3.14159265359);
  float angle = iArc.x + (2.0 * position.x - 1.0) * halfWidth;
  // Segments are chords. Push the outer edge out so that they do not cut into the circle.
  if (position.y > 0.5) r /= cos(halfWidth / uSegments);
  vLocal = r * vec2(cos(angle), sin(angle));
  vFrame = iFrame;
  vArc = iArc;
  vParams = iParams;
  vMore = iMore;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(iFrame.xy + vLocal, 0.0, 1.0);
}
