in float vAcross;
in vec3 vColor;
out vec4 outColor;

void main() {
  outColor = vec4(vColor * exp(-2.0 * vAcross * vAcross), 1.0);
}
