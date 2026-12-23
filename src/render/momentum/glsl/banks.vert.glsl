in vec3 aLight;
out vec3 vLight;
out vec3 vDir;
void main() {
  vLight = aLight;
  vDir = position;
  // The banks are far out, so only the direction counts.
  // At the far end of the depth, so that everything solid hides it.
  gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww;
}
