out vec3 vNormalW;
out vec3 vWorld;
out float vAhead; // 1 at the tip, 0 at the widest place
void main() {
  vAhead = -position.z;
  vec4 at = modelMatrix * vec4(position, 1.0);
  vWorld = at.xyz;
  vNormalW = normalize(transpose(inverse(mat3(modelMatrix))) * position);
  gl_Position = projectionMatrix * viewMatrix * at;
}
