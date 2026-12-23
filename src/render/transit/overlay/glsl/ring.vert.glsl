// A strip bent around a circle and widened by a few pixels on each side.
in vec4 iShape; // centre.xy, inner radius, outer radius (su)
in vec4 iStyle; // kind, line width px, dashes, dash phase
in vec4 iColor;
in vec4 iArc; // start, sweep, glow, gap px
uniform float uSuPerPx;
out vec2 vLocal;
out vec2 vTrail; // share of the way to the tail, pixels from the centre line
flat out vec4 vShape;
flat out vec4 vStyle;
flat out vec4 vColor;
flat out vec4 vArc;

const float TAU = 6.28318530718;
const float SEGMENTS = 256.0;

void main() {
  vShape = iShape;
  vStyle = iStyle;
  vColor = iColor;
  vArc = iArc;
  vTrail = vec2(0.0);
  if (iStyle.x > 5.5) {
    float side = 2.0 * position.y - 1.0;
    float reach = iStyle.y * 2.0 + 2.0;
    float at = iArc.x + iArc.y * position.x;
    float spiral = iShape.z * pow(iShape.w / iShape.z, position.x);
    vTrail = vec2(position.x, side * reach);
    vLocal = (spiral + side * reach * uSuPerPx) * vec2(cos(at), sin(at));
    gl_Position = projectionMatrix * viewMatrix * vec4(iShape.xy + vLocal, 0.0, 1.0);
    return;
  }
  bool closed = iArc.y > TAU - 1e-3;
  float glowPx = iArc.z > 0.0 ? 14.0 : 0.0;
  float pad = (iStyle.y + iArc.w + glowPx + 1.5) * uSuPerPx;
  float endPad = closed ? 0.0 : pad / max(iShape.w, 1e-3);
  float angle = mix(iArc.x - endPad, iArc.x + iArc.y + endPad, position.x);
  // The chord of a segment dips inside the circle; push the outer edge out to cover it.
  float bulge = 1.0 / cos(0.5 * (iArc.y + 2.0 * endPad) / SEGMENTS);
  float radius = position.y > 0.5 ? (iShape.w + pad) * bulge : max(iShape.z - pad, 0.0);
  vLocal = radius * vec2(cos(angle), sin(angle));
  gl_Position = projectionMatrix * viewMatrix * vec4(iShape.xy + vLocal, 0.0, 1.0);
}
