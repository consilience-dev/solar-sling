in vec2 vBand;      // turn 0..1, signed distance from the line in px
in vec4 vColor;
flat in vec2 vDash; // dashes per turn, share that is drawn
flat in float vHalf;
out vec4 outColor;

void main() {
  float d = abs(vBand.y) - vHalf;
  float line = 1.0 - smoothstep(-0.5, 0.5, d);
  // A dark edge keeps the ring readable against the white core of the galaxy.
  float shade = 0.6 * (1.0 - smoothstep(0.3, 3.0, d)) * (1.0 - line);
  float a = max(line, shade);
  if (vDash.x > 0.5) {
    float t = vBand.x * vDash.x;
    float w = max(fwidth(t), 1e-4);
    a *= 1.0 - smoothstep(-w, w, abs(fract(t) - 0.5) - 0.5 * vDash.y);
  }
  if (a < 0.004) discard;
  outColor = vec4(vColor.rgb * line / max(line, shade), a * vColor.a);
}
