// How far away everything is along the view, in millimetres, in three bytes: red holds the most, blue the least. White: nothing there.
in vec2 vUv;
out vec4 outColor;
uniform sampler2D tDepth;
uniform vec2 uRange;
void main() {
  float z = textureLod(tDepth, vUv, 0.0).r;
  if (z >= 1.0) { outColor = vec4(1.0); return; }
  float units = uRange.x * uRange.y / (uRange.y - z * (uRange.y - uRange.x));
  float mm = min(floor(units * 10000.0), 16777214.0);
  outColor = vec4(floor(mm / 65536.0), floor(mod(mm / 256.0, 256.0)), mod(mm, 256.0), 255.0) / 255.0;
}
