uniform float uPower;
uniform vec3 uColor;
in vec3 vNormalW;
in vec3 vWorld;
in float vAhead;
out vec4 outColor;
void main() {
  // Thin gas is brightest where the eye looks along it. No flicker and no bands: that is how such a haze glows.
  float face = abs(dot(normalize(vNormalW), normalize(cameraPosition - vWorld)));
  float edge = pow(1.0 - face, 2.2);
  float ahead = smoothstep(-0.05, 0.55, vAhead);
  outColor = vec4(uColor * uPower * ahead * (0.09 + 0.9 * edge), 0.0);
}
