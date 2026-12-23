in vec3 vColor;
in vec2 vAcross;
out vec4 outColor;
void main() {
  vec2 a = clamp(1.0 - vAcross * vAcross, 0.0, 1.0);
  outColor = vec4(vColor * a.y * a.y * a.x, 1.0);
}
