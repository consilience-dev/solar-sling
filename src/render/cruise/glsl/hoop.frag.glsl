in vec2 vBand;      // turn 0..1, signed distance from the line in px
in vec4 vColor;
flat in vec2 vDash; // dashes per turn, share that is drawn
flat in float vHalf;
out vec4 outColor;

void main() {
  float a = vColor.a * (1.0 - smoothstep(vHalf - 0.5, vHalf + 0.5, abs(vBand.y)));
  if (vDash.x > 0.5) {
    float t = vBand.x * vDash.x;
    float w = max(fwidth(t), 1e-4);
    a *= 1.0 - smoothstep(-w, w, abs(fract(t) - 0.5) - 0.5 * vDash.y);
  }
  outColor = vec4(vColor.rgb, a);
}
