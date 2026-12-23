in vec4 iPlace; // centre.xy, turn, kind
in vec4 iSize; // half extents (su), param, glow
in vec4 iColor;
uniform float uSuPerPx;
const float GLOW_PX = 13.0;
out vec2 vPx; // position in the glyph's own axes, pixels
flat out vec2 vHalf;
flat out vec4 vInfo; // kind, param, glow
flat out vec4 vColor;

void main() {
  float pad = 1.5 + (iSize.w > 0.0 ? GLOW_PX : 0.0);
  vHalf = iSize.xy / uSuPerPx;
  vPx = position.xy * (vHalf + pad);
  float c = cos(iPlace.z);
  float s = sin(iPlace.z);
  vInfo = vec4(iPlace.w, iSize.z, iSize.w, 0.0);
  vColor = iColor;
  gl_Position = projectionMatrix * viewMatrix
    * vec4(iPlace.xy + mat2(c, s, -s, c) * vPx * uSuPerPx, 0.0, 1.0);
}
