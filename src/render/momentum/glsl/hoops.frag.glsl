in vec4 vShade;
in float vAway;
out vec4 outColor;

void main() {
  float px = fwidth(vShade.w);
  float dash = smoothstep(0.32 + px, 0.32, abs(fract(vShade.w) - 0.5));
  // Up close a hoop is a bar across the picture, so it fades before that.
  float near = 0.6 * smoothstep(CLOSE.x, CLOSE.y, vAway) + 0.4 * smoothstep(CLOSE.y, 3.0 * CLOSE.y, vAway);
  outColor = vec4(vShade.rgb * dash * near, 1.0);
}
